// Keep the build, Web App Manifest, Workbox, local preview and tests on one path.
// The default development build stays at the domain root.
export function sitePath(mode = '') {
  const configured = process.env.PAGES_BASE_PATH ?? (mode === 'pages' ? '/still-here/' : '/')
  if (
    !/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(configured) ||
    configured.split('/').some((segment) => segment === '.' || segment === '..')
  ) {
    throw new Error('PAGES_BASE_PATH 应为以斜线起止的路径，例如 /still-here/ 或 /')
  }
  return configured
}
