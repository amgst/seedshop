export type CategoryName =
  | 'Fashion'
  | 'Electronics'
  | 'Furniture'
  | 'Beauty'
  | 'Home Decor'
  | 'Digital Print';

export const CATEGORIES: CategoryName[] = [
  'Fashion',
  'Electronics',
  'Furniture',
  'Beauty',
  'Home Decor',
  'Digital Print',
];

export interface ProductOption {
  name: string;
  values: string[];
}

export interface ProductVariant {
  id: string;
  title: string;
  sku: string;
  price: string;
  compareAtPrice?: string;
  optionValues: Record<string, string>;
  inventoryQuantity: number;
}

export interface DemoProduct {
  id: string;
  handle: string;
  title: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  category: CategoryName;
  productType: string;
  vendor: string;
  sku: string;
  options: ProductOption[];
  variants: ProductVariant[];
  imagePaths: string[];
  tags: string[];
  status: 'ACTIVE' | 'DRAFT';
  collectionSlugs: string[];
  isCustom?: boolean;
}

export interface DemoCollection {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: CategoryName;
  templateId: string;
  imagePath: string;
  productCount: number;
}

export interface StoreTemplate {
  id: string;
  slug: string;
  name: string;
  category: CategoryName;
  description: string;
  productCount: number;
  collectionCount: number;
  coverImage: string;
  highlights: string[];
  collectionSlugs: string[];
  productIds: string[];
}

export interface ShopifyStoreConnection {
  shopDomain: string;
  shopName: string;
  planName?: string;
  currencyCode?: string;
  scopes: string;
  connectionMethod: 'oauth' | 'custom_app_token';
  connectedAt: string;
}

export interface ImportItemResult {
  resourceType: 'product' | 'collection';
  demoKey: string;
  title: string;
  category: string;
  templateName?: string;
  status: 'imported' | 'skipped_duplicate' | 'failed';
  shopifyResourceId?: string;
  shopifyGid?: string;
  warningMessage?: string;
  errorMessage?: string;
  timestamp: string;
}

export interface ImportJobProgress {
  jobId: string;
  shopDomain: string;
  jobType: 'single' | 'bulk' | 'template' | 'collection';
  templateId?: string;
  templateName?: string;
  status: 'running' | 'completed' | 'completed_with_errors' | 'failed';
  totalCount: number;
  processedCount: number;
  successCount: number;
  failedCount: number;
  skippedDuplicatesCount: number;
  currentItemTitle?: string;
  throttleRemaining?: number;
  results: ImportItemResult[];
  startedAt: string;
  completedAt?: string;
}

export interface CleanupResourceInput {
  resourceType: 'product' | 'collection';
  shopifyResourceId: string;
  title: string;
}

export interface CleanupResultItem {
  resourceType: 'product' | 'collection';
  shopifyResourceId: string;
  title: string;
  status: 'deleted' | 'not_found' | 'failed';
  errorMessage?: string;
}
