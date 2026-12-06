// Node test: the app's other binaries and Objective-C, with the real engine. Pass the game dylib, the launcher
// executable (Contents/MacOS/boundless), libsteam_api.dylib, clang.wasm, cxxfilt.wasm and the sysroot directory.
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { makeTools } from '../src/tools.js';
import { Project } from '../src/store.js';
const [, , dylib, launcher, steamApi, clangWasm, cxxfiltWasm, sysDir] = process.argv;
const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
const eng = await new Engine().init({ iced: fs.readFileSync(new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)), clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles });
await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)), { sha: 'main' });
await eng.addImage('boundless', new Uint8Array(fs.readFileSync(launcher)), { sha: 'launcher' });
await eng.addImage('libsteam_api.dylib', new Uint8Array(fs.readFileSync(steamApi)), { sha: 'steam' });
const project = new Project({ binary: { sha: 'main' } });
const tools = makeTools({ engine: eng, project, save() {}, onProgress() {} });
let fails = 0;
const run = async (name, args, sections = {}, expect = null) => {
  const r = await tools[name]({ args, sections });
  console.log(`\n### ${name} ${args}\n` + r.output.split('\n').slice(0, +(process.env.L || 18)).join('\n'));
  if (expect && !expect.test(r.output)) { fails++; console.log(`!!! expected ${expect}`); }
  return r;
};
await run('image', '', {}, /\* main[\s\S]*boundless[\s\S]*libsteam_api/);
await run('objc', '', {}, /NativeEntryView : NSOpenGLView/);
await run('image', 'boundless', {}, /built -Os/);
await run('objc', 'GameWindow', {}, /NSView<NativeEntryView> \*mGameView; \/\/ offset 80/);
await run('objc', 'Solid', {}, /@property \(retain\) NSColor \*background/);
await run('disasm', '-[AppDelegate applicationDidFinishLaunching:]', {}, /\[\[NSUserDefaults standardUserDefaults\] setBool:forKey:\]/);
await run('xrefs', 'sel:setNeedsDisplay:', {}, /-\[SolidView mouseEntered:\]/);
await run('xrefs', '-[SolidView drawRect:]', {}, /sends[\s\S]*set/);
await run('class', 'AppDelegate', {}, /std::vector<std::string> mArgv/);
const src = `#import <Cocoa/Cocoa.h>
@interface SolidView : NSView { BOOL hovering; NSColor *background; NSColor *hover; }
@property (nonatomic, retain) NSColor *background;
@property (nonatomic, retain) NSColor *hover;
@end
@implementation SolidView
@dynamic hover;
- (void)drawRect:(NSRect)dirtyRect
{
    [super drawRect:dirtyRect];
    if (hovering) [hover set];
    else [background set];
    NSRectFillUsingOperation(dirtyRect, NSCompositeSourceOver);
}
- (void)setBackground:(NSColor *)color { background = color; [color retain]; [self setNeedsDisplay:YES]; }
- (NSColor *)background { return background; }
- (BOOL)isOpaque { return NO; }
- (void)mouseEntered:(NSEvent *)theEvent { hovering = YES; [self setNeedsDisplay:YES]; }
- (void)mouseExited:(NSEvent *)theEvent { hovering = NO; [self setNeedsDisplay:YES]; }
@end
`;
await run('check', '', { source: src }, /mouseExited:\]: MATCHES/);
const all = `#import <Cocoa/Cocoa.h>
#import <AudioToolbox/AudioToolbox.h>
#import <Carbon/Carbon.h>
#import <IOKit/IOKitLib.h>
#import <OpenGL/gl3.h>
#import <OpenGL/glext.h>
#include <mach/mach.h>
#include <string>
static void touch() { glBindFramebufferEXT(GL_FRAMEBUFFER_EXT, 0); glBlendFuncSeparatei(0, GL_ONE, GL_ZERO, GL_ONE, GL_ZERO); AUGraph g; NewAUGraph(&g); UCKeyTranslate(0, kVK_ANSI_A, kUCKeyActionDown, 0, LMGetKbdType(), 0, 0, 0, 0, 0); IOObjectRelease(0); (void)mach_absolute_time(); NSLog(@"%@", [[NSBundle mainBundle] resourcePath]); }
void dc_touch() { touch(); }`;
await run('check', 'lang=objective-c++', { source: all }, /Compiled, but none of its functions exist/);
await run('image', 'libsteam_api.dylib', {}, /Valve/);
await run('find', 'SteamAPI_Init', {}, /No matches in game code/);
await run('image', 'main');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
