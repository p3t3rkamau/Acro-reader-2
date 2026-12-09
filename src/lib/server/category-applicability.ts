import 'server-only';

import { prisma } from '@/lib/db/prisma';

type CategoryApplicabilityRecord = {
  id: string;
  parentId: string | null;
  variants: Array<{ variantId: string }>;
};

/**
 * A category with no explicit variant assignments is shared. A category with
 * assignments is visible only when every selected aircraft variant is covered.
 * Ancestor assignments also apply, so a restricted department cannot expose
 * unrestricted-looking descendants under another aircraft.
 */
export async function isCategoryAvailableForVariants(
  categoryId: string,
  variantIds: string[],
): Promise<boolean> {
  if (!variantIds.length) return false;

  const categories = await prisma.documentCategory.findMany({
    where: { isActive: true },
    select: {
      id: true,
      parentId: true,
      variants: { select: { variantId: true } },
    },
  });
  const byId = new Map<string, CategoryApplicabilityRecord>(categories.map((category) => [category.id, category]));
  const selected = new Set(variantIds);
  const visited = new Set<string>();
  let current = byId.get(categoryId);

  if (!current) return false;
  while (current) {
    if (visited.has(current.id)) return false;
    visited.add(current.id);
    const assigned = current.variants.map((item) => item.variantId);
    if (assigned.length && [...selected].some((id) => !assigned.includes(id))) return false;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return true;
}
