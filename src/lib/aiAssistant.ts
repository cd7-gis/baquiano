/**
 * Client-side AI assistant integration.
 * - Builds territorial context from already-computed stats (no raw geometry).
 * - Excludes community_reports_local_count from provider context.
 * - Sends community context only when the user explicitly authorizes it for a query.
 * - Never sends photos, coordinates, IDs, descriptions, or personal data.
 */

import { buildAiContext, type BaquianoAiContext, type TerritorialIndicator } from './aiContext.ts'
import { resolveApiBase } from './communitySync.ts'
import type { CommunityReport } from '../domain/communityReport.ts'
import type { TerritorialStatsSummary } from './networkStats.ts'

export type AiStatus = 'available' | 'unavailable' | 'unknown'

export interface AiSourceReference {
  source_name: string
  entity: string
  information_type: string
  product: string
  source_date: string | null
  reference_id: string
  url: string | null
}

export interface AiAskResult {
  status: 'ok' | 'unavailable' | 'error'
  answer: string
  sources: AiSourceReference[]
  data_timestamp: string | null
  limitations: string[]
  insufficient_evidence: boolean
  generated_at: string | null
}

export interface CommunitySelection {
  reportIds: string[]
  authorized: boolean
}

const MAX_COMMUNITY_ITEMS = 5

export function buildProviderContext(
  stats: TerritorialStatsSummary,
  locale: 'es' | 'en',
  generatedAtUtc = new Date().toISOString(),
): BaquianoAiContext {
  const ctx = buildAiContext(stats, locale, generatedAtUtc)
  // Never send device-local community report count to the provider.
  const indicators = ctx.indicators.filter(
    (i: TerritorialIndicator) => i.indicatorId !== 'community_reports_local_count',
  )
  return { ...ctx, indicators }
}

export function buildCommunityContextPayload(
  reports: readonly CommunityReport[],
  selectedIds: readonly string[],
  authorized: boolean,
): { authorized: true; items: Array<{ reportType: CommunityReport['type']; createdDate: string; animalContext?: string }> } | null {
  if (!authorized) return null
  const idSet = new Set(selectedIds)
  const items = reports
    .filter((r) => idSet.has(r.id))
    .slice(0, MAX_COMMUNITY_ITEMS)
    .map((r) => ({
      reportType: r.type,
      createdDate: r.createdAt.slice(0, 10),
      ...(r.type === 'ANIMAL_ON_PATH' && r.animalContext ? { animalContext: r.animalContext } : {}),
    }))
  if (items.length === 0) return null
  return { authorized: true, items }
}

export function describeCommunityContextForUser(
  reports: readonly CommunityReport[],
  selectedIds: readonly string[],
): string[] {
  const idSet = new Set(selectedIds)
  return reports
    .filter((r) => idSet.has(r.id))
    .slice(0, MAX_COMMUNITY_ITEMS)
    .map((r) => `${r.type} / ${r.createdAt.slice(0, 10)}`)
}

export async function fetchAiStatus(): Promise<AiStatus> {
  const base = resolveApiBase()
  if (!base) return 'unavailable'
  try {
    const resp = await fetch(`${base}/api/ai/status`, { method: 'GET', headers: { Accept: 'application/json' } })
    if (!resp.ok) return 'unavailable'
    const body = (await resp.json()) as { status?: string }
    return body?.status === 'available' ? 'available' : 'unavailable'
  } catch {
    // Offline or unreachable backend: status unknown/unavailable for generation.
    return 'unavailable'
  }
}

export async function askTerritorialAssistant(args: {
  question: string
  locale: 'es' | 'en'
  stats: TerritorialStatsSummary
  reports: readonly CommunityReport[]
  selectedReportIds: readonly string[]
  communityAuthorized: boolean
  signal?: AbortSignal
}): Promise<AiAskResult> {
  const base = resolveApiBase()
  if (!base) {
    return {
      status: 'unavailable',
      answer: '',
      sources: [],
      data_timestamp: null,
      limitations: [],
      insufficient_evidence: true,
      generated_at: null,
    }
  }

  const context = buildProviderContext(args.stats, args.locale)
  const communityContext = buildCommunityContextPayload(
    args.reports,
    args.selectedReportIds,
    args.communityAuthorized,
  )

  const payload: Record<string, unknown> = {
    question: args.question,
    context,
  }
  if (communityContext) payload.communityContext = communityContext

  const resp = await fetch(`${base}/api/ai/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal: args.signal,
  })

  const body = (await resp.json().catch(() => null)) as AiAskResult | null
  if (!body || typeof body !== 'object') {
    return {
      status: 'error',
      answer: '',
      sources: [],
      data_timestamp: null,
      limitations: [],
      insufficient_evidence: true,
      generated_at: null,
    }
  }
  return body
}
