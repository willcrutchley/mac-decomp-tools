// Node test: the lean layer — short names in output, tb:: accepted as input, repeated outputs not resent, budget.
import { abbrev, expandArgs, shortCall } from '../src/compact.js';
import { resultsMessage, resetSeen, brief } from '../src/protocol.js';
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
ok(abbrev('void turbulenz::boundless::Screen::SetTabPanelEnable(std::__1::basic_string<char, std::__1::char_traits<char>, std::__1::allocator<char> > const&, bool)') === 'void tb::Screen::SetTabPanelEnable(std::string const&, bool)', 'abbrev: tb:: and std::string');
ok(abbrev('std::__1::vector<turbulenz::boundless::Item, std::__1::allocator<turbulenz::boundless::Item> >') === 'std::vector<tb::Item>', 'abbrev: vector default allocator');
ok(expandArgs('tb::BuyingPlinthScreen::PreSetup') === 'turbulenz::boundless::BuyingPlinthScreen::PreSetup' && expandArgs('xtb::y') === 'xtb::y', 'tb:: expands in commands only as a namespace');
const fake = { functions: [{ pretty: 'turbulenz::boundless::A::f(int)' }, { pretty: 'turbulenz::boundless::A::f(float)' }, { pretty: 'turbulenz::boundless::B::g(int, int)' }] };
fake._ovl = undefined; ok(shortCall(fake, 'turbulenz::boundless::B::g(int, int)') === 'B::g(…)' && shortCall(fake, 'turbulenz::boundless::A::f(int)') === 'A::f(int)', 'calls: parameters only for overloads');
resetSeen('t'); const big = 'x'.repeat(500);
const m1 = resultsMessage('p', [{ tool: 'find', args: 'Foo', output: big }], 24000, 't');
const m2 = resultsMessage('p', [{ tool: 'find', args: 'Foo', output: big }], 24000, 't');
const m3 = resultsMessage('p', [{ tool: 'find', args: 'Foo', output: big }], 24000, 'other');
ok(m1.includes(big) && /unchanged: same output as round 1/.test(m2) && m3.includes(big), 'a repeated output is not resent in the same chat, but is in another');
const m4 = resultsMessage('p', [{ tool: 'check', args: 'f', output: big }], 24000, 't'); const m5 = resultsMessage('p', [{ tool: 'check', args: 'f', output: big }], 24000, 't');
ok(m5.includes(big), 'check results are always sent');
const b = brief({ projectId: 'p', info: { id: 'boundless.dylib', functions: 62687, textSize: 13e6, minos: '10.13', sdk: '10.14' }, progress: { matched: 0, attempted: 0, total: 20918 }, headers: [], focus: '' });
ok(b.length < 10500, `brief is ${b.length} chars (was 22k with seventy tools)`);
ok(/`look <ref>/.test(b) && /`say/.test(b) && /harness:/.test(b) && /`tb::`/.test(b) && !/dossier|study <function>/.test(b), 'brief: the ten verbs, references, the harness and the tb:: legend; no old names');
