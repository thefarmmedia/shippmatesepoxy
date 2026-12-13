function submitForm(btn){
  if (btn.disabled) return;
  var box = leadFormBox(btn);
  var fields = {};
  box.querySelectorAll('.fg').forEach(function(g){
    var lab = g.querySelector('label');
    var el  = g.querySelector('input,select,textarea');
    if (!lab || !el) return;
    fields[lab.textContent.trim()] = (el.value || '').trim();
  });
  function find(re){
    var k = Object.keys(fields).filter(function(k){ return re.test(k); })[0];
    return k ? fields[k] : '';
  }
  var first = find(/first/i), last = find(/last/i);
  var phone = find(/phone/i), email = find(/e-?mail/i);
  if (!first && !last){ alert('Please enter your name so we know who to contact.'); return; }
  if (!phone && !email){ alert('Please add a phone number or email so we can reach you.'); return; }

  var label = btn ? btn.textContent : '';
  if (btn){ btn.disabled = true; btn.textContent = 'Sending...'; }

  var payload = {
    'bot-field': box.querySelector?.('[name=bot-field]')?.value || '',
    firstName: first,
    lastName: last,
    name: (first + ' ' + last).trim(),
    phone: phone,
    email: email,
    city_zip: find(/city|zip|postal/i) || (box.dataset ? box.dataset.serviceCity || '' : ''),
    service: find(/service|coating system/i),
    sqft: find(/square|sq ?ft|footage|garage size/i),
    notes: find(/detail|project|message|tell us|floor condition/i),
    source: 'Shipp-Mates Epoxy of the Ozarks Website Quote Form',
    page: window.location.href,
    page_title: document.title,
    request_type: 'Estimate request',
    best_time_to_contact: find(/best time/i),
    referral: find(/hear about/i)
  };

  sendEstimate(payload).then(function(sent){
    if (btn){ btn.disabled = false; btn.textContent = label; }
    if (sent){
      alert("Thank you! We'll be in touch within 1 business day.\n\nFor immediate help call 417-255-6890");
    } else {
      alert("We couldn't send your request. Please call 417-255-6890 or email shippmatesepoxy@gmail.com.");
    }
  });
}

function leadFormBox(btn){
  var el = btn;
  while (el && el !== document.body){
    if (el.querySelectorAll && el.querySelectorAll('.fg').length >= 3) return el;
    el = el.parentElement;
  }
  return document.body;
}

async function sendEstimate(payload) {
  if (payload['bot-field']) return false;
  try {
    const response = await fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        'form-name': 'estimate-request',
        'bot-field': '',
        ...payload
      }).toString(),
      signal: globalThis.AbortSignal?.timeout?.(15000),
      keepalive: true
    });
    return response.ok && !response.redirected;
  } catch {
    return false;
  }
}
