// Who creates render targets: every caller of GraphicsDevice::CreateRenderTarget, grouped by owning class, with how many
// times it creates one and the other GPU resources it sets up around them. A draft for the Render screen until the
// agent documents passes with their inputs and outputs.
export function renderTargetOwners(t, x) {
  const create = t.functions.find((f) => /^turbulenz::GraphicsDevice::CreateRenderTarget\(/.test(f.pretty || ''));
  if (!create) return [];
  const callers = [...new Set([...(x.callers[create.name] || []), ...(create.aliases || []).flatMap((a) => x.callers[a] || [])])].map((k) => t.functions[k]).filter(Boolean);
  const owners = new Map();
  for (const f of callers) {
    const cal = t.callees(f);
    const n = cal.filter((c) => c.name === create.name).reduce((a, c) => a + c.n, 0) || 1;
    const count = (re) => cal.filter((c) => re.test(t.pretty(c.name))).reduce((a, c) => a + c.n, 0);
    const pretty = (f.pretty || f.name).replace(/\(.*$/, '').replace(/^turbulenz::(boundless::)?/, '');
    const owner = pretty.replace(/::\$_\d+.*$|::operator\(\).*$/, '').split('::').slice(0, -1).join('::') || pretty;
    const o = owners.get(owner) || { owner, targets: 0, textures: 0, buffers: 0, fns: [] };
    o.targets += n; o.textures += count(/GraphicsDevice::CreateTexture/); o.buffers += count(/GraphicsDevice::CreateRenderBuffer/);
    o.fns.push({ fn: f.name, name: pretty.split('::').slice(-1)[0] || pretty, size: f.size, n });
    owners.set(owner, o);
  }
  return [...owners.values()].sort((a, b) => b.targets - a.targets || a.owner.localeCompare(b.owner));
}
