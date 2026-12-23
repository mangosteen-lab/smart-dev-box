/**
 * executeTool() plus analytics: one tool_run, then tool_success or tool_error.
 * Only the tool id, its category, the operation type and a coarse error
 * category are reported — never the input, output or error message.
 */
import { track, errorCategoryFor, operationFor, type AnalyticsSurface, type AnalyticsParams } from '../analytics';
import { executeTool, getToolById } from './registry';
import { isPluginToolId } from './plugin-registry';
import type { ToolResult } from './types';

export function toolAnalyticsParams(toolId: string): AnalyticsParams {
  if (isPluginToolId(toolId)) return { tool_id: 'custom_plugin', operation: 'other' };
  const tool = getToolById(toolId);
  return {
    tool_id: toolId,
    tool_category: tool ? tool.category.toLowerCase().replace(/[^a-z]+/g, '_') : undefined,
    operation: operationFor(toolId),
  };
}

export function trackToolOutcome(toolId: string, surface: AnalyticsSurface, result: ToolResult, thrown = false) {
  const base = { ...toolAnalyticsParams(toolId), surface };
  if (result.error) track('tool_error', { ...base, error_category: errorCategoryFor({ error: result.error, thrown }) });
  else if (result.output) track('tool_success', base);
}

export async function runToolTracked(
  toolId: string,
  input: string,
  surface: AnalyticsSurface,
  options?: Record<string, unknown>,
): Promise<ToolResult> {
  track('tool_run', { ...toolAnalyticsParams(toolId), surface });
  const result = await executeTool(toolId, input, options);
  trackToolOutcome(toolId, surface, result);
  return result;
}
