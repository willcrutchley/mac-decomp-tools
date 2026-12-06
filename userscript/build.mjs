// Bundle the userscript (engine included) into one file for the Userscripts app.
import { build } from 'esbuild';
import fs from 'node:fs';
const pkgVersion = '0.1.0';
const banner = `// ==UserScript==
// @name         Mac Decomp for Arena
// @namespace    mac-decomp-arena
// @version      ${pkgVersion}
// @description  Matching decompilation of a macOS x86-64 binary, driven by Arena's model: local disassembly, Apple clang 10 in WebAssembly, and function diffs.
// @license      AGPL-3.0-or-later
// @match        https://arena.ai/*
// @match        https://www.arena.ai/*
// @match        https://lmarena.ai/*
// @match        https://www.lmarena.ai/*
// @run-at       document-idle
// @inject-into  content
// @noframes
// @grant        GM.xmlHttpRequest
// @connect      willcrutchley.github.io
// @connect      codeload.github.com
// @connect      github.com
// ==/UserScript==
// Bundles iced-x86 (MIT), @bjorn3/browser_wasi_shim (MIT/Apache-2.0). Arena integration adapted from LearnHarness for Arena.
`;
fs.mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', target: ['safari15'],
  outfile: 'dist/mac-decomp.user.js', banner: { js: banner }, legalComments: 'none', minify: true,
  define: { __VERSION__: JSON.stringify(pkgVersion) }, logLevel: 'info', charset: 'utf8',
});
let out = fs.readFileSync('dist/mac-decomp.user.js', 'utf8').replace(/"__VERSION__"|'__VERSION__'/g, JSON.stringify(pkgVersion));
fs.writeFileSync('dist/mac-decomp.user.js', out);
console.log('size', (out.length / 1024).toFixed(0), 'KB');
