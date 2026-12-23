/**
 * Live counts for copy such as "150 tools". Server-side only: importing the
 * registry registers every built-in tool, so client components should receive
 * these numbers as props instead of importing this module.
 */
import '../tools';
import { getAllTools } from '../tools/registry';
import { TOOL_SEO_DATA } from '../tools/seo-data';
import { TOOL_CATEGORIES } from './categories';

/** Built-in tools registered in the app (plugins excluded). */
export const TOOL_COUNT = getAllTools().length;

/** Published /tools/<slug> landing pages. */
export const TOOL_PAGE_COUNT = TOOL_SEO_DATA.length;

export const CATEGORY_COUNT = TOOL_CATEGORIES.length;
