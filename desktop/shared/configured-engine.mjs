export function liveProofreadAllowed(mode) {
  return mode === 'light' || mode === 'custom' || mode === 'account'
}

export function configuredEngineFallback(mode, endpoint, error) {
  if (mode === 'offline') return ''
  if (error) return error
  if (endpoint) return ''
  if (mode === 'light') return 'Light AI is not available. Built-in checks still run. No text was sent.'
  if (mode === 'custom') return 'The selected custom engine is not connected. No text was sent.'
  if (mode === 'account') return 'The selected account engine is not signed in. No text was sent.'
  return 'That proofreading engine is not available. No text was sent.'
}

export async function proofreadWithConfiguredEngine(text, mode, resolveEndpoint, proofread) {
  if (!liveProofreadAllowed(mode)) {
    return { issues: [], label: '', fallback: configuredEngineFallback(mode, null), requested: false }
  }
  let endpoint = null
  let failure = ''
  try {
    endpoint = await resolveEndpoint()
  } catch (error) {
    failure = error instanceof Error ? error.message : 'The selected engine is not available.'
  }
  if (!endpoint) {
    return { issues: [], label: '', fallback: configuredEngineFallback(mode, null, failure), requested: false }
  }
  const result = await proofread(text, endpoint)
  return { issues: result.issues || [], label: endpoint.label || '', fallback: '', requested: true }
}
