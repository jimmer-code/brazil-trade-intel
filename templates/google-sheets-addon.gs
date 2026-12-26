/**
 * Brazil Trade Intel — Google Sheets Custom Functions (Zero Dependencies)
 *
 * Setup (3 steps):
 *   1. Open Google Sheets -> Extensions -> Apps Script -> paste this file -> Save.
 *   2. Run menu: "Brazil Trade Intel -> Set Email (50 free/mo)" (or paste your paid API key).
 *   3. Use in any cell:
 *        =BR_LANDED_COST(25, "PA", "shopee_br", 85)
 *        =BR_CLIFF_ALERT(25, "PA", "shopee_br", 85)
 *
 * Optional 5th parameter (freightUsd) defaults to 5 USD if omitted.
 */

var BTI_ENDPOINT = 'https://br.acity.me/v1/sheets/calc';
var BTI_PROP_EMAIL = 'BTI_EMAIL';
var BTI_PROP_API_KEY = 'BTI_API_KEY';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Brazil Trade Intel')
    .addItem('Set Email (50 free/mo)', 'btiConfigureEmail')
    .addItem('Set Paid API Key', 'btiConfigureApiKey')
    .addItem('Clear Credentials', 'btiClearCredentials')
    .addToUi();
}

function btiConfigureEmail() {
  var ui = SpreadsheetApp.getUi();
  var res = ui.prompt(
    'Brazil Trade Intel — Free Quota (50/mo)',
    'Enter your email (stored only in your Sheet UserProperties; server stores SHA-256 hash only):',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() === ui.Button.OK) {
    var email = res.getResponseText().trim();
    PropertiesService.getUserProperties().setProperty(BTI_PROP_EMAIL, email);
    ui.alert('Saved email for 50 free calls/month.');
  }
}

function btiConfigureApiKey() {
  var ui = SpreadsheetApp.getUi();
  var res = ui.prompt(
    'Brazil Trade Intel — Paid API Key',
    'Paste your bti_live_... API key (unlocks unlimited credits up to your balance):',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() === ui.Button.OK) {
    var key = res.getResponseText().trim();
    PropertiesService.getUserProperties().setProperty(BTI_PROP_API_KEY, key);
    ui.alert('Saved API key.');
  }
}

function btiClearCredentials() {
  var props = PropertiesService.getUserProperties();
  props.deleteProperty(BTI_PROP_EMAIL);
  props.deleteProperty(BTI_PROP_API_KEY);
  SpreadsheetApp.getUi().alert('Cleared Brazil Trade Intel credentials.');
}

function btiSha256Hex_(input) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var byteVal = digest[i] < 0 ? digest[i] + 256 : digest[i];
    hex += (byteVal < 16 ? '0' : '') + byteVal.toString(16);
  }
  return hex;
}

function btiCallCalc_(fobUsd, uf, channel, retailPriceBrl, freightUsd) {
  var fob = Number(fobUsd);
  if (!isFinite(fob) || fob <= 0) {
    return { ok: false, cellMessage: 'Enter valid FOB USD > 0' };
  }

  var props = PropertiesService.getUserProperties();
  var email = (props.getProperty(BTI_PROP_EMAIL) || '').trim();
  var apiKey = (props.getProperty(BTI_PROP_API_KEY) || '').trim();

  if (!apiKey && !email) {
    return {
      ok: false,
      cellMessage: 'Menu -> Brazil Trade Intel -> Set Email (50 free/mo) or API Key'
    };
  }

  var payload = {
    fobUsd: fob,
    freightUsd: freightUsd === undefined || freightUsd === '' ? 5 : Number(freightUsd),
    uf: String(uf || 'SP').trim().toUpperCase(),
    channel: String(channel || 'shopee_br').trim().toLowerCase()
  };

  if (retailPriceBrl !== undefined && retailPriceBrl !== '') {
    var price = Number(retailPriceBrl);
    if (isFinite(price) && price > 0) {
      payload.retailPriceBrl = price;
    }
  }
  if (apiKey) {
    payload.apiKey = apiKey;
  } else {
    payload.email = email;
  }

  var cacheKey = 'bti:' + btiSha256Hex_(JSON.stringify(payload));
  var cache = CacheService.getUserCache();
  var cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (_err) {
      // Fall through to live fetch.
    }
  }

  var response = UrlFetchApp.fetch(BTI_ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  var text = response.getContentText() || '{}';
  var data;
  try {
    data = JSON.parse(text);
  } catch (_err) {
    return { ok: false, cellMessage: 'API error (HTTP ' + response.getResponseCode() + ')' };
  }

  if (data && data.ok === true) {
    cache.put(cacheKey, text, 600); // Cache successful calculations for 10 min.
  }
  return data;
}

/**
 * Returns Brazil 2026 landed cost (Lei 15.502/2026) and margin summary.
 *
 * @param {number} fobUsd Merchandise FOB value in USD.
 * @param {string} [uf="SP"] 2-letter Brazilian state UF (e.g. "SP", "PA", "RJ").
 * @param {string} [channel="shopee_br"] shopee_br | mercadolivre | tiktok_shop_br | amazon_br
 * @param {number} [retailPriceBrl] Optional retail price in BRL.
 * @param {number} [freightUsd=5] Optional freight in USD (defaults to 5).
 * @return {string} Landed cost and recommended regime summary.
 * @customfunction
 */
function BR_LANDED_COST(fobUsd, uf, channel, retailPriceBrl, freightUsd) {
  var data = btiCallCalc_(fobUsd, uf, channel, retailPriceBrl, freightUsd);
  if (!data || !data.ok) {
    return (data && data.cellMessage) ? data.cellMessage : ((data && data.message) || 'Error');
  }
  var regime = data.recommendedRegime === 'remessa_conforme' ? 'RTS' : 'Formal';
  var parts = [
    '$' + Number(data.landedCostUsd).toFixed(2),
    '(R$' + Number(data.landedCostBrl).toFixed(2) + ')',
    regime,
    'ICMS ' + data.activeIcmsRatePct + '%'
  ];
  if (typeof data.netMarginPct === 'number') {
    parts.push('Margin ' + data.netMarginPct.toFixed(1) + '%');
  }
  return parts.join(' | ');
}

/**
 * Returns marketplace price-cliff alert (Shopee R$80/100/200, ML R$79, TikTok R$50, Amazon R$79).
 *
 * @param {number} fobUsd Merchandise FOB value in USD.
 * @param {string} [uf="SP"] 2-letter Brazilian state UF.
 * @param {string} [channel="shopee_br"] shopee_br | mercadolivre | tiktok_shop_br | amazon_br
 * @param {number} [retailPriceBrl] Retail price in BRL.
 * @param {number} [freightUsd=5] Optional freight in USD (defaults to 5).
 * @return {string} Cliff warning or OK message.
 * @customfunction
 */
function BR_CLIFF_ALERT(fobUsd, uf, channel, retailPriceBrl, freightUsd) {
  var data = btiCallCalc_(fobUsd, uf, channel, retailPriceBrl, freightUsd);
  if (!data || !data.ok) {
    return (data && data.cellMessage) ? data.cellMessage : ((data && data.message) || 'Error');
  }
  return data.cliffAlert || 'OK - No cliff triggered';
}
