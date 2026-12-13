const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

const shared = fs.readFileSync(path.join(root,'estimate-request.js'),'utf8');
for (const name of fs.readdirSync(root).filter(name => name.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(root, name), 'utf8');
  test(name + ': lead entry points load the correct Netlify handler', () => {
    assert.doesNotMatch(html,/leadconnectorhq/);
    if (html.includes('submitForm(this)') || html.includes('submitPhotoRequest()')) {
      assert.ok(html.includes('src="/estimate-request.js"'));
      assert.ok(html.includes('id="estimate-time-1"'));
    }
    if (html.includes('data-quote-calculator')) assert.ok(html.includes('src="/quote-calculator.js"'));
  });
}
test('exactly two Netlify form declarations', () => {
  const forms = fs.readdirSync(root).filter(f=>f.endsWith('.html')).flatMap(f =>
    [...fs.readFileSync(path.join(root,f),'utf8').matchAll(/<form name="([^"]+)"[^>]+data-netlify="true"/g)].map(m=>m[1]));
  assert.deepEqual(forms.sort(), ['estimate-request','instant-quote']);
});
test('estimate submissions require Netlify acceptance', async () => {
  let sent;
  const context = vm.createContext({ URLSearchParams, fetch: async (url, options) => {
    sent = new URLSearchParams(options.body);
    return { ok: false };
  }});
  vm.runInContext(shared, context);
  assert.equal(await context.sendEstimate({best_time_to_contact:'Tue & Wed'}),false);
  assert.equal(sent.get('form-name'),'estimate-request');
  assert.equal(sent.get('best_time_to_contact'),'Tue & Wed');
  context.fetch = async () => { throw Error('Offline'); };
  assert.equal(await context.sendEstimate({}), false);
  context.fetch = async () => ({ ok:true });
  assert.equal(await context.sendEstimate({}), true);
  assert.equal(await context.sendEstimate({'bot-field':'spam'}), false);
});
{
  const submit = shared.slice(0,shared.indexOf('function leadFormBox'));
  const name = 'contact.html';
  test(name + ': the form distinguishes failed delivery from accepted delivery', async () => {
    const fields = { 'First Name': 'Test', Phone: '417-555-0100', 'Garage Size': '2-Car Garage', 'Floor Condition': 'Cracks near the door' };
    const box = {
      dataset: { serviceCity: 'Lebanon, MO' },
      querySelectorAll() { return Object.entries(fields).map(([label, value]) => ({
        querySelector(selector) { return selector === 'label' ? { textContent: label } : { value }; }
      })); }
    };
    let accepted = false;
    let payload;
    const alerts = [];
    const context = vm.createContext({
      document: { title: 'Garage Floors' }, window: { location: { href: originForTest(name) } },
      leadFormBox: () => box, alert: message => alerts.push(message),
      sendEstimate: async data => { payload = data; return accepted; }
    });
    vm.runInContext(submit, context);
    const button = { textContent: 'Request Quote', disabled: false };
    context.submitForm(button);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(alerts.pop(), /couldn't send/i);
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, 'Request Quote');
    assert.equal(payload.city_zip, 'Lebanon, MO');
    assert.equal(payload.sqft, '2-Car Garage');
    assert.equal(payload.notes, 'Cracks near the door');
    accepted = true;
    context.submitForm(button);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(alerts.pop(), /Thank you/i);
    assert.equal(button.disabled, false);
  });
}

function originForTest(name) { return 'https://shippmatesepoxy.com/' + name; }

test('calculator preserves Shipp-Mates rates for all six finishes', () => {
  const js = fs.readFileSync(path.join(root, 'quote-calculator.js'), 'utf8');
  const state = { sqft: 500, condition: 'good', layout: 'standard' };
  const context = vm.createContext({ state });
  vm.runInContext(js.slice(js.indexOf('const SYSTEMS'), js.indexOf('function proceedToUnlock')), context);
  const ranges = {
    flake: [3000, 3750], quartz: [3000, 4000], metallic: [7000, 8000],
    acid: [2500, 3000], grindseal: [2000, 2500], outdoor: [4000, 4500]
  };
  for (const [system, expected] of Object.entries(ranges)) {
    state.system = system;
    const { low, high } = context.calcEstimate();
    assert.deepEqual([low, high], expected);
  }
  Object.assign(state, { system: 'quartz', condition: 'rough', layout: 'complex' });
  assert.equal(context.calcEstimate().low, 3850);
});

test('Netlify recognizes the calculator fields and receives the contact preference', async () => {
  const js = fs.readFileSync(path.join(root, 'quote-calculator.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'instant-quote.html'), 'utf8');
  const form = html.match(/<form name="instant-quote"[^>]+>[\s\S]*?<\/form>/)[0];
  assert.match(form, /data-netlify="true"/);
  assert.match(form, /netlify-honeypot="bot-field"/);
  assert.doesNotMatch(js, /leadconnectorhq/);
  const payload = js.split('const payload = {')[1].split('};')[0];
  for (const [, key] of payload.matchAll(/^      (\w+)[:,]/gm)) {
    assert.ok(form.includes('name="' + key + '"'), key);
  }
  const time = 'Tue 4–6 & Sat morning';
  let response = { ok: false };
  const context = vm.createContext({ URLSearchParams, fetch: async (url, options) => {
    assert.equal(url, '/');
    assert.equal(options.method, 'POST');
    const body = new URLSearchParams(options.body);
    assert.equal(body.get('form-name'), 'instant-quote');
    assert.equal(body.get('best_time_to_contact'), time);
    return response;
  }});
  vm.runInContext(js.slice(js.indexOf('async function submitCalculatorLead'), js.indexOf('function showResult')), context);
  const submit = () => context.submitCalculatorLead({ best_time_to_contact: time });
  assert.equal(await submit(), false);
  response = { ok: true, redirected: true };
  assert.equal(await submit(), false);
  response = { ok: true, redirected: false };
  assert.equal(await submit(), true);
});
