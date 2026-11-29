// Pure catalog query logic shared by the Express API (server.ts) and the
// browser's static fallback (src/lib/catalogApi.ts), so both answer identically.
import { CATEGORIES, type CategoryName, type DemoCollection, type DemoProduct, type StoreTemplate } from './types.ts';

export interface CatalogData {
  products: DemoProduct[];
  collections: DemoCollection[];
  templates: StoreTemplate[];
}

export interface ProductQuery {
  search?: string;
  category?: string;
  productType?: string;
  status?: string;
  idsOnly?: boolean;
  page?: number;
  limit?: number;
}

export function getCatalogSummaryFrom(catalog: CatalogData) {
  const categoryCounts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<CategoryName, number>;
  for (const p of catalog.products) {
    categoryCounts[p.category]++;
  }
  return {
    totalProducts: catalog.products.length,
    totalCollections: catalog.collections.length,
    totalTemplates: catalog.templates.length,
    categoryCounts,
  };
}

export function queryCatalogProducts(catalog: CatalogData, q: ProductQuery) {
  const search = (q.search || '').trim().toLowerCase();
  const category = q.category || 'All';
  const productType = q.productType || 'All';
  const status = q.status || 'All';
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 24));

  let filtered = catalog.products;
  if (category !== 'All') filtered = filtered.filter((p) => p.category === category);
  if (productType !== 'All') filtered = filtered.filter((p) => p.productType === productType);
  if (status !== 'All') filtered = filtered.filter((p) => p.status === status);
  if (search) {
    filtered = filtered.filter(
      (p) =>
        p.title.toLowerCase().includes(search) ||
        p.vendor.toLowerCase().includes(search) ||
        p.sku.toLowerCase().includes(search) ||
        p.productType.toLowerCase().includes(search) ||
        p.tags.some((t) => t.toLowerCase().includes(search))
    );
  }

  if (q.idsOnly) {
    return { total: filtered.length, ids: filtered.map((p) => p.id) };
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const items = filtered.slice(start, start + limit);

  const productTypes = Array.from(
    new Set(
      (category !== 'All' ? catalog.products.filter((p) => p.category === category) : catalog.products).map(
        (p) => p.productType
      )
    )
  ).sort();

  return { items, total, page: safePage, limit, totalPages, productTypes };
}

export function getTemplateDetailFrom(catalog: CatalogData, templateId: string) {
  const template = catalog.templates.find((t) => t.id === templateId);
  if (!template) return null;
  const collections = catalog.collections.filter((c) => c.templateId === template.id);
  const productIdSet = new Set(template.productIds);
  const products = catalog.products.filter((p) => productIdSet.has(p.id));
  return { template, collections, products };
}
