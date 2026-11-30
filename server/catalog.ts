import type {
  CategoryName,
  DemoCollection,
  DemoProduct,
  ProductOption,
  ProductVariant,
  StoreTemplate,
} from '../src/shared/types.ts';
import type { FocalBox, ProductMediaSpec } from './imageRenderer.ts';
import { PRODUCT_IMAGE_SLOTS, productImageFilename } from './imageRenderer.ts';
import { getCatalogSummaryFrom } from '../src/shared/catalogQuery.ts';

const FILE_FASHION_APPAREL = 'demo_fashion_apparel_1795857725011.jpg';
const FILE_FASHION_KNITWEAR = 'fashion_knitwear_shirts_1795860342779.jpg';
const FILE_FASHION_LEATHER = 'demo_fashion_leather_1795857727310.jpg';
const FILE_FASHION_FOOTWEAR = 'fashion_footwear_accessories_1795860343356.jpg';
const FILE_ELECTRONICS_AUDIO = 'demo_electronics_audio_1795857726169.jpg';
const FILE_ELECTRONICS_DAC = 'electronics_dac_speaker_1795860344317.jpg';
const FILE_ELECTRONICS_DESK = 'workspace_keyboard_power_1795859849244.jpg';
const FILE_FURNITURE = 'demo_furniture_chair_1795857726035.jpg';
const FILE_FURNITURE_DESK = 'furniture_desk_lighting_1795860344070.jpg';
const FILE_FURNITURE_TABLE = 'furniture_travertine_storage_1795860343757.jpg';
const FILE_BEAUTY = 'demo_beauty_skincare_1795857726973.jpg';
const FILE_BEAUTY_CREAM = 'beauty_cream_cleanser_spf_1795860344164.jpg';
const FILE_HOME_VASE = 'demo_homedecor_vase_1795857726755.jpg';
const FILE_HOME_CANDLE = 'botanical_candle_linen_1795859848859.jpg';
const FILE_PRINT_OVERVIEW = 'demo_photo_prints_1795859581360.jpg';
const FILE_PRINT_POLAROID = 'polaroid_photo_prints_1795859847684.jpg';
const FILE_PRINT_TILES = 'sticky_photo_wall_tiles_1795859848158.jpg';
const FILE_PRINT_MUG_CUBE = 'photo_mug_rotating_cube_1795859847397.jpg';
const FILE_PRINT_LABELS = 'waterproof_labels_stickers_1795859848613.jpg';

const IMG_FASHION_APPAREL = `/media/images/${FILE_FASHION_APPAREL}`;
const IMG_FASHION_LEATHER = `/media/images/${FILE_FASHION_LEATHER}`;
const IMG_ELECTRONICS = `/media/images/${FILE_ELECTRONICS_AUDIO}`;
const IMG_ELECTRONICS_DESK = `/media/images/${FILE_ELECTRONICS_DESK}`;
const IMG_FURNITURE = `/media/images/${FILE_FURNITURE}`;
const IMG_BEAUTY = `/media/images/${FILE_BEAUTY}`;
const IMG_HOME_DECOR = `/media/images/${FILE_HOME_VASE}`;
const IMG_HOME_CANDLE = `/media/images/${FILE_HOME_CANDLE}`;
const IMG_DIGITAL_PRINT = `/media/images/${FILE_PRINT_OVERVIEW}`;
const IMG_PRINT_POLAROID = `/media/images/${FILE_PRINT_POLAROID}`;
const IMG_PRINT_TILES = `/media/images/${FILE_PRINT_TILES}`;
const IMG_PRINT_MUG_CUBE = `/media/images/${FILE_PRINT_MUG_CUBE}`;
const IMG_PRINT_LABELS = `/media/images/${FILE_PRINT_LABELS}`;

const FULL_FRAME: FocalBox = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };

interface CategoryBlueprint {
  category: CategoryName;
  count: number;
  skuPrefix: string;
  vendors: string[];
  adjectives: string[];
  seriesNames?: string[];
  nouns: Array<{
    name: string;
    productType: string;
    basePrice: number;
    option1Name: string;
    option1Values: string[];
    option2Name: string;
    option2Values: string[];
    prefixes?: string[];
    editions?: string[];
    imageOverride?: string;
    primaryFile?: string;
    secondaryFile?: string;
    primaryFocus?: FocalBox;
    secondaryFocus?: FocalBox;
    allowFlip?: boolean;
    collectionSlug: string;
  }>;
  materials: string[];
  defaultImage: string;
  secondaryImage: string;
  defaultFile: string;
  secondaryFile: string;
  allowFlip?: boolean;
}

const BLUEPRINTS: CategoryBlueprint[] = [
  {
    category: 'Fashion',
    count: 120,
    skuPrefix: 'FSH',
    vendors: ['Nordic Loom', 'Atelier Vance', 'Kanso Apparel', 'Marrow & Co.', 'Soren Studio'],
    adjectives: ['Heavyweight', 'Tailored', 'Organic', 'Relaxed', 'Brushed', 'Merino', 'Selvedge', 'Structured'],
    materials: [
      '420gsm organic loop-back cotton',
      'Italian virgin wool blend',
      'washed Belgian linen',
      'vegetable-tanned full-grain calfskin',
      'Japanese selvedge twill',
      'fine-gauge Australian merino',
    ],
    defaultImage: IMG_FASHION_APPAREL,
    secondaryImage: IMG_FASHION_LEATHER,
    defaultFile: FILE_FASHION_APPAREL,
    secondaryFile: FILE_FASHION_LEATHER,
    allowFlip: true,
    nouns: [
      {
        name: 'Crewneck Sweatshirt',
        productType: 'Knitwear',
        basePrice: 118,
        option1Name: 'Size',
        option1Values: ['S', 'M', 'L', 'XL'],
        option2Name: 'Color',
        option2Values: ['Oatmeal', 'Charcoal', 'Sage'],
        collectionSlug: 'outerwear-knitwear',
      },
      {
        name: 'Overshirt Jacket',
        productType: 'Outerwear',
        basePrice: 195,
        option1Name: 'Size',
        option1Values: ['S', 'M', 'L', 'XL'],
        option2Name: 'Color',
        option2Values: ['Charcoal', 'Espresso', 'Navy'],
        collectionSlug: 'outerwear-knitwear',
      },
      {
        name: 'Pleated Trouser',
        productType: 'Bottoms',
        basePrice: 165,
        option1Name: 'Size',
        option1Values: ['28', '30', '32', '34'],
        option2Name: 'Color',
        option2Values: ['Slate', 'Sand', 'Black'],
        primaryFile: FILE_FASHION_KNITWEAR,
        primaryFocus: { x: 0.20, y: 0.54, w: 0.62, h: 0.40 },
        secondaryFile: FILE_FASHION_APPAREL,
        collectionSlug: 'tailored-essentials',
      },
      {
        name: 'Oxford Button-Down',
        productType: 'Shirts',
        basePrice: 128,
        option1Name: 'Size',
        option1Values: ['S', 'M', 'L', 'XL'],
        option2Name: 'Color',
        option2Values: ['Ivory', 'Sky Blue', 'Ash'],
        primaryFile: FILE_FASHION_KNITWEAR,
        primaryFocus: { x: 0.52, y: 0.08, w: 0.34, h: 0.50 },
        secondaryFile: FILE_FASHION_APPAREL,
        collectionSlug: 'tailored-essentials',
      },
      {
        name: 'Crossbody Saddle Bag',
        productType: 'Bags',
        basePrice: 285,
        option1Name: 'Size',
        option1Values: ['Compact', 'Standard'],
        option2Name: 'Color',
        option2Values: ['Cognac', 'Black', 'Walnut'],
        imageOverride: IMG_FASHION_LEATHER,
        primaryFile: FILE_FASHION_LEATHER,
        secondaryFile: FILE_FASHION_APPAREL,
        collectionSlug: 'leather-goods',
      },
      {
        name: 'Court Suede Sneaker',
        productType: 'Footwear',
        basePrice: 220,
        option1Name: 'Size',
        option1Values: ['EU 40', 'EU 41', 'EU 42', 'EU 43'],
        option2Name: 'Color',
        option2Values: ['Sandstone', 'Chalk', 'Taupe'],
        imageOverride: IMG_FASHION_LEATHER,
        primaryFile: FILE_FASHION_FOOTWEAR,
        primaryFocus: { x: 0.04, y: 0.40, w: 0.44, h: 0.38 },
        secondaryFile: FILE_FASHION_LEATHER,
        collectionSlug: 'minimalist-footwear',
      },
      {
        name: 'Ribbed Merino Beanie',
        productType: 'Accessories',
        basePrice: 54,
        option1Name: 'Size',
        option1Values: ['One Size'],
        option2Name: 'Color',
        option2Values: ['Oat', 'Olive', 'Obsidian'],
        primaryFile: FILE_FASHION_FOOTWEAR,
        primaryFocus: { x: 0.54, y: 0.60, w: 0.42, h: 0.34 },
        secondaryFile: FILE_FASHION_KNITWEAR,
        collectionSlug: 'everyday-accessories',
      },
      {
        name: 'Structured Weekender Tote',
        productType: 'Bags',
        basePrice: 245,
        option1Name: 'Size',
        option1Values: ['Medium', 'Large'],
        option2Name: 'Color',
        option2Values: ['Saddle Tan', 'Espresso'],
        imageOverride: IMG_FASHION_LEATHER,
        primaryFile: FILE_FASHION_LEATHER,
        secondaryFile: FILE_FASHION_APPAREL,
        collectionSlug: 'leather-goods',
      },
      {
        name: 'Cashmere Blend Cardigan',
        productType: 'Knitwear',
        basePrice: 210,
        option1Name: 'Size',
        option1Values: ['XS', 'S', 'M', 'L'],
        option2Name: 'Color',
        option2Values: ['Bone', 'Heather Gray'],
        primaryFile: FILE_FASHION_KNITWEAR,
        primaryFocus: { x: 0.20, y: 0.08, w: 0.36, h: 0.50 },
        secondaryFile: FILE_FASHION_APPAREL,
        collectionSlug: 'outerwear-knitwear',
      },
      {
        name: 'Derby Leather Loafer',
        productType: 'Footwear',
        basePrice: 295,
        option1Name: 'Size',
        option1Values: ['EU 40', 'EU 41', 'EU 42', 'EU 44'],
        option2Name: 'Color',
        option2Values: ['Chestnut', 'Black'],
        imageOverride: IMG_FASHION_LEATHER,
        primaryFile: FILE_FASHION_FOOTWEAR,
        primaryFocus: { x: 0.32, y: 0.24, w: 0.44, h: 0.38 },
        secondaryFile: FILE_FASHION_LEATHER,
        collectionSlug: 'minimalist-footwear',
      },
    ],
  },
  {
    category: 'Electronics',
    count: 100,
    skuPrefix: 'ELC',
    vendors: ['Vespera Audio', 'Tactile Labs', 'Monolith Tech', 'Klangwerk', 'Circuit Studio'],
    adjectives: ['Anodized', 'Wireless', 'Precision', 'Reference', 'Acoustic', 'Compact', 'Studio', 'Magnetic'],
    materials: [
      'CNC-machined 6061 aluminum chassis',
      'balanced planar magnetic drivers',
      'braided oxygen-free copper cabling',
      'low-latency Bluetooth 5.4 transceiver',
      'high-density GaN power architecture',
      'matte bead-blasted alloy housing',
    ],
    defaultImage: IMG_ELECTRONICS,
    secondaryImage: IMG_ELECTRONICS_DESK,
    defaultFile: FILE_ELECTRONICS_AUDIO,
    secondaryFile: FILE_ELECTRONICS_DESK,
    allowFlip: false,
    nouns: [
      {
        name: 'Over-Ear ANC Headphones',
        productType: 'Audio',
        basePrice: 349,
        option1Name: 'Finish',
        option1Values: ['Space Gray', 'Silver', 'Obsidian'],
        option2Name: 'Edition',
        option2Values: ['Standard', 'Studio Kit'],
        collectionSlug: 'studio-audio',
      },
      {
        name: 'Desktop DAC Amplifier',
        productType: 'Audio',
        basePrice: 279,
        option1Name: 'Finish',
        option1Values: ['Bead-Blasted Silver', 'Graphite'],
        option2Name: 'Input',
        option2Values: ['USB-C + Optical', 'Balanced XLR'],
        primaryFile: FILE_ELECTRONICS_DAC,
        primaryFocus: { x: 0.36, y: 0.40, w: 0.58, h: 0.48 },
        secondaryFile: FILE_ELECTRONICS_AUDIO,
        collectionSlug: 'studio-audio',
      },
      {
        name: 'Mechanical Keycap Desk Keyboard',
        productType: 'Workspace',
        basePrice: 189,
        option1Name: 'Switch',
        option1Values: ['Tactile Brown', 'Linear Red', 'Silent'],
        option2Name: 'Color',
        option2Values: ['Warm Aluminum', 'Anodized Slate'],
        primaryFile: FILE_ELECTRONICS_DESK,
        primaryFocus: { x: 0.10, y: 0.18, w: 0.58, h: 0.40 },
        secondaryFile: FILE_ELECTRONICS_DESK,
        collectionSlug: 'desk-workspace',
      },
      {
        name: 'GaN 140W USB-C Hub Charger',
        productType: 'Power',
        basePrice: 98,
        option1Name: 'Plug',
        option1Values: ['US', 'EU', 'UK'],
        option2Name: 'Color',
        option2Values: ['Titanium', 'Matte Black'],
        primaryFile: FILE_ELECTRONICS_DESK,
        primaryFocus: { x: 0.42, y: 0.50, w: 0.28, h: 0.44 },
        secondaryFile: FILE_ELECTRONICS_DESK,
        collectionSlug: 'portable-power',
      },
      {
        name: 'MagSafe Aluminum Desk Dock',
        productType: 'Accessories',
        basePrice: 79,
        option1Name: 'Mount',
        option1Values: ['Weighted Base', 'Clamp'],
        option2Name: 'Color',
        option2Values: ['Silver', 'Charcoal'],
        primaryFile: FILE_ELECTRONICS_DESK,
        primaryFocus: { x: 0.62, y: 0.20, w: 0.32, h: 0.58 },
        secondaryFile: FILE_ELECTRONICS_AUDIO,
        collectionSlug: 'smart-accessories',
      },
      {
        name: 'Portable Studio Monitor Speaker',
        productType: 'Audio',
        basePrice: 229,
        option1Name: 'Configuration',
        option1Values: ['Single', 'Stereo Pair'],
        option2Name: 'Color',
        option2Values: ['Raw Alloy', 'Graphite'],
        primaryFile: FILE_ELECTRONICS_DAC,
        primaryFocus: { x: 0.12, y: 0.14, w: 0.44, h: 0.58 },
        secondaryFile: FILE_ELECTRONICS_AUDIO,
        collectionSlug: 'studio-audio',
      },
      {
        name: 'Thunderbolt 4 NVMe Enclosure',
        productType: 'Workspace',
        basePrice: 135,
        option1Name: 'Capacity',
        option1Values: ['Enclosure Only', '1TB Pre-Installed', '2TB Pre-Installed'],
        option2Name: 'Color',
        option2Values: ['Slate Gray'],
        primaryFile: FILE_ELECTRONICS_DESK,
        primaryFocus: { x: 0.16, y: 0.48, w: 0.34, h: 0.30 },
        secondaryFile: FILE_ELECTRONICS_DESK,
        collectionSlug: 'desk-workspace',
      },
      {
        name: '20,000mAh PD Power Bank',
        productType: 'Power',
        basePrice: 112,
        option1Name: 'Output',
        option1Values: ['65W', '100W'],
        option2Name: 'Color',
        option2Values: ['Silver', 'Matte Black'],
        primaryFile: FILE_ELECTRONICS_DESK,
        primaryFocus: { x: 0.20, y: 0.46, w: 0.52, h: 0.46 },
        secondaryFile: FILE_ELECTRONICS_AUDIO,
        collectionSlug: 'portable-power',
      },
    ],
  },
  {
    category: 'Furniture',
    count: 100,
    skuPrefix: 'FRN',
    vendors: ['Solvang Living', 'Hearth & Timber', 'Atelier Oak', 'Formhaus', 'Kvadrat Home'],
    adjectives: ['Scandinavian', 'Solid Oak', 'Architectural', 'Minimalist', 'Curved', 'Modular', 'Hand-Joined', 'Low-Profile'],
    materials: [
      'FSC-certified kiln-dried white oak',
      'Belgian bouclé upholstery',
      'oiled American walnut veneer',
      'powder-coated matte architectural steel',
      'hand-rubbed natural linseed oil finish',
      'mortise-and-tenon solid ash joinery',
    ],
    defaultImage: IMG_FURNITURE,
    secondaryImage: IMG_HOME_DECOR,
    defaultFile: FILE_FURNITURE,
    secondaryFile: FILE_HOME_VASE,
    allowFlip: true,
    nouns: [
      {
        name: 'Bouclé Lounge Chair',
        productType: 'Seating',
        basePrice: 890,
        option1Name: 'Wood',
        option1Values: ['White Oak', 'Smoked Oak', 'Walnut'],
        option2Name: 'Upholstery',
        option2Values: ['Cream Bouclé', 'Warm Oatmeal', 'Charcoal Wool'],
        collectionSlug: 'seating-lounge',
      },
      {
        name: 'Dining Armchair',
        productType: 'Seating',
        basePrice: 440,
        option1Name: 'Wood',
        option1Values: ['Natural Oak', 'Black Ash'],
        option2Name: 'Seat',
        option2Values: ['Natural Linen', 'Cognac Leather'],
        primaryFile: FILE_FURNITURE_DESK,
        primaryFocus: { x: 0.12, y: 0.54, w: 0.38, h: 0.44 },
        secondaryFile: FILE_FURNITURE,
        collectionSlug: 'seating-lounge',
      },
      {
        name: 'Trestle Writing Desk',
        productType: 'Tables & Desks',
        basePrice: 1120,
        option1Name: 'Width',
        option1Values: ['140cm', '160cm', '180cm'],
        option2Name: 'Finish',
        option2Values: ['White Oak', 'Walnut'],
        primaryFile: FILE_FURNITURE_DESK,
        primaryFocus: { x: 0.20, y: 0.48, w: 0.70, h: 0.46 },
        secondaryFile: FILE_FURNITURE_TABLE,
        collectionSlug: 'tables-desks',
      },
      {
        name: 'Travertine Plinth Coffee Table',
        productType: 'Tables & Desks',
        basePrice: 780,
        option1Name: 'Diameter',
        option1Values: ['85cm', '105cm'],
        option2Name: 'Stone',
        option2Values: ['Ivory Travertine', 'Silver Travertine'],
        primaryFile: FILE_FURNITURE_TABLE,
        primaryFocus: { x: 0.15, y: 0.50, w: 0.72, h: 0.38 },
        secondaryFile: FILE_FURNITURE_DESK,
        collectionSlug: 'tables-desks',
      },
      {
        name: 'Spun Brass Pendant Lamp',
        productType: 'Lighting',
        basePrice: 320,
        option1Name: 'Size',
        option1Values: ['30cm', '45cm'],
        option2Name: 'Finish',
        option2Values: ['Brushed Brass', 'Matte Chalk'],
        primaryFile: FILE_FURNITURE_DESK,
        primaryFocus: { x: 0.40, y: 0.02, w: 0.28, h: 0.38 },
        secondaryFile: FILE_FURNITURE_DESK,
        collectionSlug: 'architectural-lighting',
      },
      {
        name: 'Modular Shelving Credenza',
        productType: 'Storage',
        basePrice: 1340,
        option1Name: 'Width',
        option1Values: ['150cm', '200cm'],
        option2Name: 'Finish',
        option2Values: ['Natural Oak', 'Espresso Ash'],
        primaryFile: FILE_FURNITURE_TABLE,
        primaryFocus: { x: 0.22, y: 0.32, w: 0.56, h: 0.28 },
        secondaryFile: FILE_FURNITURE,
        collectionSlug: 'storage-shelving',
      },
      {
        name: 'Alabaster Table Lamp',
        productType: 'Lighting',
        basePrice: 265,
        option1Name: 'Height',
        option1Values: ['32cm', '42cm'],
        option2Name: 'Base',
        option2Values: ['Honed Stone', 'Brushed Bronze'],
        primaryFile: FILE_FURNITURE_DESK,
        primaryFocus: { x: 0.24, y: 0.30, w: 0.22, h: 0.34 },
        secondaryFile: FILE_HOME_CANDLE,
        collectionSlug: 'architectural-lighting',
      },
      {
        name: 'Slatted Media Console',
        productType: 'Storage',
        basePrice: 1190,
        option1Name: 'Width',
        option1Values: ['160cm', '210cm'],
        option2Name: 'Wood',
        option2Values: ['White Oak', 'Walnut'],
        primaryFile: FILE_FURNITURE_TABLE,
        primaryFocus: { x: 0.20, y: 0.30, w: 0.60, h: 0.30 },
        secondaryFile: FILE_FURNITURE_DESK,
        collectionSlug: 'storage-shelving',
      },
    ],
  },
  {
    category: 'Beauty',
    count: 100,
    skuPrefix: 'BTY',
    vendors: ['Botanica Vera', 'Lumiére Lab', 'Kanso Apothecary', 'Sera Skin', 'Pure Dermis'],
    adjectives: ['Botanical', 'Restorative', 'Hydrating', 'Barrier', 'Clarifying', 'Peptide', 'Concentrated', 'Soothing'],
    materials: [
      'cold-pressed rosehip & squalane complex',
      '2% stabilized vitamin C & ferulic extract',
      'ceramide-rich oat lipid emulsion',
      'micro-molecular hyaluronic acid',
      'niacinamide & green tea ferment',
      'fragrance-free dermatological base',
    ],
    defaultImage: IMG_BEAUTY,
    secondaryImage: IMG_BEAUTY,
    defaultFile: FILE_BEAUTY,
    secondaryFile: FILE_BEAUTY,
    allowFlip: false,
    nouns: [
      {
        name: 'Botanical Radiance Serum',
        productType: 'Serums',
        basePrice: 68,
        option1Name: 'Volume',
        option1Values: ['30ml', '50ml'],
        option2Name: 'Formula',
        option2Values: ['Original', 'Sensitive'],
        collectionSlug: 'botanical-serums',
      },
      {
        name: 'Overnight Repair Facial Oil',
        productType: 'Serums',
        basePrice: 74,
        option1Name: 'Volume',
        option1Values: ['15ml', '30ml'],
        option2Name: 'Blend',
        option2Values: ['Squalane + Bakuchiol', 'Blue Tansy'],
        collectionSlug: 'botanical-serums',
      },
      {
        name: 'Ceramide Barrier Cream',
        productType: 'Moisturizers',
        basePrice: 58,
        option1Name: 'Size',
        option1Values: ['50ml Jar', '100ml Refill'],
        option2Name: 'Texture',
        option2Values: ['Rich Cream', 'Gel-Cream'],
        primaryFile: FILE_BEAUTY_CREAM,
        primaryFocus: { x: 0.22, y: 0.46, w: 0.26, h: 0.36 },
        secondaryFile: FILE_BEAUTY,
        collectionSlug: 'barrier-moisturizers',
      },
      {
        name: 'Amino Acid Gel Cleanser',
        productType: 'Cleansers',
        basePrice: 38,
        option1Name: 'Volume',
        option1Values: ['120ml', '250ml'],
        option2Name: 'Scent',
        option2Values: ['Unscented', 'Chamomile'],
        primaryFile: FILE_BEAUTY_CREAM,
        primaryFocus: { x: 0.42, y: 0.20, w: 0.22, h: 0.62 },
        secondaryFile: FILE_BEAUTY,
        collectionSlug: 'daily-cleansers',
      },
      {
        name: 'Hinoki & Cedar Body Wash',
        productType: 'Body Care',
        basePrice: 44,
        option1Name: 'Volume',
        option1Values: ['250ml', '500ml'],
        option2Name: 'Profile',
        option2Values: ['Hinoki Wood', 'Bergamot Leaf'],
        primaryFile: FILE_BEAUTY_CREAM,
        primaryFocus: { x: 0.36, y: 0.20, w: 0.34, h: 0.62 },
        secondaryFile: FILE_BEAUTY,
        collectionSlug: 'body-bath-rituals',
      },
      {
        name: 'Mineral SPF 50 Fluid',
        productType: 'Sun Care',
        basePrice: 46,
        option1Name: 'Size',
        option1Values: ['50ml', '100ml'],
        option2Name: 'Tint',
        option2Values: ['Sheer Untinted', 'Warm Sheer'],
        primaryFile: FILE_BEAUTY_CREAM,
        primaryFocus: { x: 0.58, y: 0.24, w: 0.22, h: 0.58 },
        secondaryFile: FILE_BEAUTY,
        collectionSlug: 'barrier-moisturizers',
      },
      {
        name: 'Rosemary Scalp Treatment',
        productType: 'Hair Care',
        basePrice: 52,
        option1Name: 'Volume',
        option1Values: ['50ml', '100ml'],
        option2Name: 'Formula',
        option2Values: ['Leave-In', 'Pre-Wash'],
        secondaryFile: FILE_BEAUTY_CREAM,
        collectionSlug: 'grooming-hair',
      },
      {
        name: 'Enzyme Exfoliating Polish',
        productType: 'Cleansers',
        basePrice: 49,
        option1Name: 'Size',
        option1Values: ['60g', '120g'],
        option2Name: 'Intensity',
        option2Values: ['Gentle', 'Resurfacing'],
        primaryFile: FILE_BEAUTY_CREAM,
        primaryFocus: { x: 0.16, y: 0.38, w: 0.38, h: 0.44 },
        secondaryFile: FILE_BEAUTY,
        collectionSlug: 'daily-cleansers',
      },
    ],
  },
  {
    category: 'Home Decor',
    count: 100,
    skuPrefix: 'DCR',
    vendors: ['Vellamo Ceramics', 'Linen & Clay', 'Nordic Hearth', 'Atelier Terracotta', 'Kanso Objects'],
    adjectives: ['Hand-Thrown', 'Speckled', 'Sculptural', 'Raw Linen', 'Beeswax', 'Architectural', 'Matte', 'Artisanal'],
    materials: [
      'wheel-thrown speckled stoneware clay',
      '100% pure unbleached Belgian flax linen',
      'hand-poured raw apiary beeswax',
      'kiln-fired matte reactive glaze',
      'turned European white oak',
      'hand-loomed organic cotton boucle',
    ],
    defaultImage: IMG_HOME_DECOR,
    secondaryImage: IMG_HOME_CANDLE,
    defaultFile: FILE_HOME_VASE,
    secondaryFile: FILE_HOME_CANDLE,
    allowFlip: false,
    nouns: [
      {
        name: 'Stoneware Amphora Vase',
        productType: 'Vases',
        basePrice: 84,
        option1Name: 'Height',
        option1Values: ['18cm', '26cm', '34cm'],
        option2Name: 'Glaze',
        option2Values: ['Speckled Oat', 'Raw Sand', 'Charcoal'],
        allowFlip: true,
        collectionSlug: 'stoneware-vases',
      },
      {
        name: 'Beeswax Pillar Candle',
        productType: 'Candles',
        basePrice: 34,
        option1Name: 'Size',
        option1Values: ['Short 10cm', 'Tall 18cm'],
        option2Name: 'Scent',
        option2Values: ['Unscented Honey', 'Cedar & Vetiver'],
        primaryFile: FILE_HOME_CANDLE,
        primaryFocus: { x: 0.22, y: 0.26, w: 0.34, h: 0.56 },
        secondaryFile: FILE_HOME_CANDLE,
        collectionSlug: 'artisanal-candles',
      },
      {
        name: 'Washed Belgian Linen Throw',
        productType: 'Textiles',
        basePrice: 138,
        option1Name: 'Size',
        option1Values: ['140x200cm', '160x220cm'],
        option2Name: 'Color',
        option2Values: ['Natural Flax', 'Warm Oat', 'Moss'],
        primaryFile: FILE_HOME_CANDLE,
        primaryFocus: { x: 0.38, y: 0.16, w: 0.60, h: 0.60 },
        secondaryFile: FILE_FURNITURE,
        collectionSlug: 'belgian-linen-textiles',
      },
      {
        name: 'Turned Oak Candle Tray',
        productType: 'Table Accents',
        basePrice: 48,
        option1Name: 'Diameter',
        option1Values: ['14cm', '22cm'],
        option2Name: 'Finish',
        option2Values: ['Natural Oak', 'Smoked Oak'],
        primaryFile: FILE_HOME_CANDLE,
        primaryFocus: { x: 0.15, y: 0.45, w: 0.70, h: 0.45 },
        secondaryFile: FILE_HOME_VASE,
        collectionSlug: 'wall-table-accents',
      },
      {
        name: 'Shallow Ceramic Fruit Bowl',
        productType: 'Table Accents',
        basePrice: 72,
        option1Name: 'Diameter',
        option1Values: ['24cm', '32cm'],
        option2Name: 'Glaze',
        option2Values: ['Chalk Matte', 'Warm Clay'],
        allowFlip: true,
        collectionSlug: 'stoneware-vases',
      },
      {
        name: 'Amber Apothecary Soy Candle',
        productType: 'Candles',
        basePrice: 42,
        option1Name: 'Weight',
        option1Values: ['220g', '400g'],
        option2Name: 'Note',
        option2Values: ['Fig & Santal', 'Smoked Cypress', 'Sea Salt'],
        primaryFile: FILE_HOME_CANDLE,
        primaryFocus: { x: 0.44, y: 0.34, w: 0.36, h: 0.46 },
        secondaryFile: FILE_HOME_CANDLE,
        collectionSlug: 'artisanal-candles',
      },
      {
        name: 'Loomed Cushion Cover',
        productType: 'Textiles',
        basePrice: 56,
        option1Name: 'Size',
        option1Values: ['45x45cm', '50x70cm'],
        option2Name: 'Color',
        option2Values: ['Undyed Linen', 'Terracotta', 'Slate'],
        primaryFile: FILE_HOME_CANDLE,
        primaryFocus: { x: 0.40, y: 0.18, w: 0.56, h: 0.52 },
        secondaryFile: FILE_FURNITURE,
        collectionSlug: 'belgian-linen-textiles',
      },
      {
        name: 'Travertine Incense Holder',
        productType: 'Table Accents',
        basePrice: 39,
        option1Name: 'Form',
        option1Values: ['Sphere', 'Linear Bar'],
        option2Name: 'Stone',
        option2Values: ['Cream Travertine', 'Nero Marquina'],
        allowFlip: true,
        collectionSlug: 'wall-table-accents',
      },
    ],
  },
  {
    category: 'Digital Print',
    count: 100,
    skuPrefix: 'DPR',
    vendors: ['PrintCraft Lab', 'MemoryTile Co.', 'SnapPress Studio', 'Keepsake Print', 'PolaroidPress'],
    adjectives: ['Custom', 'Personalized', 'Vintage', 'Classic', 'Waterproof', 'Glossy', 'Matte', 'Restickable'],
    seriesNames: [
      'Pack of 12',
      'Pack of 24',
      'Gift Set',
      'Family Set',
      'Couple Set',
      'Travel Pack',
      'Black Border',
      'White Border',
      'Kids Pack',
      'Party Bundle',
      'Studio Finish',
      'Home Gallery',
    ],
    materials: [
      '300gsm acid-free archival lustre photo paper',
      'damage-free 3M restickable wall-safe adhesive backing',
      'high-gloss UV-coated magnetic ceramic laminate',
      'dishwasher-safe sublimation-printed 11oz/15oz ceramic',
      'waterproof tear-resistant vinyl with fade-proof ink',
      'crystal-clear optical acrylic with precision laser engraving',
    ],
    defaultImage: IMG_DIGITAL_PRINT,
    secondaryImage: IMG_PRINT_POLAROID,
    defaultFile: FILE_PRINT_OVERVIEW,
    secondaryFile: FILE_PRINT_POLAROID,
    allowFlip: false,
    nouns: [
      {
        name: 'Retro Polaroid Photo Prints',
        productType: 'Photo Prints',
        basePrice: 12,
        option1Name: 'Pack Size',
        option1Values: ['12 Prints', '24 Prints', '36 Prints'],
        option2Name: 'Finish',
        option2Values: ['Matte', 'Glossy'],
        prefixes: ['Custom', 'Vintage', 'Classic', 'Matte', 'Glossy'],
        editions: ['Pack of 12', 'Pack of 24', 'White Border', 'Black Border', 'Travel Pack', 'Gift Set'],
        primaryFile: FILE_PRINT_POLAROID,
        primaryFocus: { x: 0.24, y: 0.12, w: 0.52, h: 0.74 },
        secondaryFile: FILE_PRINT_OVERVIEW,
        collectionSlug: 'retro-photo-prints',
      },
      {
        name: 'Sticky Photo Wall Tiles',
        productType: 'Wall Tiles',
        basePrice: 29,
        option1Name: 'Set Size',
        option1Values: ['Set of 3', 'Set of 6', 'Set of 9'],
        option2Name: 'Frame',
        option2Values: ['Matte Black', 'Frameless Edge'],
        prefixes: ['Restickable', 'Custom', 'Frameless', 'Gallery', 'Damage-Free'],
        editions: ['Set of 3', 'Set of 6', 'Set of 9', 'Family Wall Set', 'Couple Gallery'],
        primaryFile: FILE_PRINT_TILES,
        primaryFocus: { x: 0.11, y: 0.10, w: 0.34, h: 0.54 },
        secondaryFile: FILE_PRINT_OVERVIEW,
        allowFlip: true,
        collectionSlug: 'wall-tiles-frames',
      },
      {
        name: 'Photo Fridge Magnets',
        productType: 'Photo Magnets',
        basePrice: 14,
        option1Name: 'Quantity',
        option1Values: ['4 Magnets', '8 Magnets', '12 Magnets'],
        option2Name: 'Shape',
        option2Values: ['Square 2.5x2.5"', 'Mini Polaroid'],
        prefixes: ['Custom', 'Glossy', 'Vintage', 'Square', 'Mini Polaroid'],
        editions: ['Set of 4', 'Set of 8', 'Set of 12', 'Family Pack', 'Gift Box'],
        primaryFile: FILE_PRINT_OVERVIEW,
        primaryFocus: { x: 0.04, y: 0.06, w: 0.52, h: 0.58 },
        secondaryFile: FILE_PRINT_POLAROID,
        collectionSlug: 'magnets-mugs-cubes',
      },
      {
        name: 'Hexagon Wall Photo Tiles',
        productType: 'Wall Tiles',
        basePrice: 32,
        option1Name: 'Set Size',
        option1Values: ['3 Tiles', '6 Tiles', '12 Tiles'],
        option2Name: 'Finish',
        option2Values: ['Satin Matte', 'Crisp Gloss'],
        prefixes: ['Restickable', 'Custom', 'Honeycomb', 'Satin Matte', 'Modern'],
        editions: ['3-Tile Starter', '6-Tile Wall Grid', '12-Tile Feature Wall', 'Home Gallery'],
        primaryFile: FILE_PRINT_TILES,
        primaryFocus: { x: 0.32, y: 0.10, w: 0.29, h: 0.50 },
        secondaryFile: FILE_PRINT_TILES,
        allowFlip: true,
        collectionSlug: 'wall-tiles-frames',
      },
      {
        name: 'Photo Ceramic Coffee Mug',
        productType: 'Photo Mugs',
        basePrice: 16,
        option1Name: 'Capacity',
        option1Values: ['11oz Standard', '15oz Large'],
        option2Name: 'Style',
        option2Values: ['Classic White', 'Magic Heat-Reveal'],
        prefixes: ['Custom', 'Personalized', 'Magic Heat-Reveal', 'Classic', 'Wraparound'],
        editions: ['11oz Mug', '15oz Large Mug', 'Couple Gift Box', 'Studio Print'],
        primaryFile: FILE_PRINT_MUG_CUBE,
        primaryFocus: { x: 0.02, y: 0.34, w: 0.36, h: 0.56 },
        secondaryFile: FILE_PRINT_OVERVIEW,
        allowFlip: true,
        collectionSlug: 'magnets-mugs-cubes',
      },
      {
        name: 'Rotating 6-Photo Cube',
        productType: 'Photo Cubes',
        basePrice: 28,
        option1Name: 'Size',
        option1Values: ['4x4" Standard', '5x5" Deluxe'],
        option2Name: 'Base',
        option2Values: ['Motorized Spin', 'LED Warm Light'],
        prefixes: ['Custom', 'Motorized', 'LED Warm-Light', 'Personalized', 'Crystal'],
        editions: ['4x4" Desk Size', '5x5" Deluxe', 'Anniversary Gift', 'Tabletop Display'],
        primaryFile: FILE_PRINT_MUG_CUBE,
        primaryFocus: { x: 0.34, y: 0.36, w: 0.32, h: 0.50 },
        secondaryFile: FILE_PRINT_MUG_CUBE,
        allowFlip: true,
        collectionSlug: 'magnets-mugs-cubes',
      },
      {
        name: 'Waterproof School Name Labels',
        productType: 'Name Labels',
        basePrice: 11,
        option1Name: 'Pack Size',
        option1Values: ['40 Labels', '80 Labels', '120 Labels'],
        option2Name: 'Theme',
        option2Values: ['Pastel Minimal', 'Space & Dinosaurs'],
        prefixes: ['Waterproof', 'Personalized', 'Peel & Stick', 'Dishwasher-Safe', 'Custom'],
        editions: ['40 Labels', '80 Labels', '120 Value Pack', 'Back-to-School Kit'],
        primaryFile: FILE_PRINT_LABELS,
        primaryFocus: { x: 0.01, y: 0.03, w: 0.58, h: 0.44 },
        secondaryFile: FILE_PRINT_LABELS,
        collectionSlug: 'labels-tags-stickers',
      },
      {
        name: 'Photo Booth Strip Prints',
        productType: 'Photo Prints',
        basePrice: 10,
        option1Name: 'Quantity',
        option1Values: ['4 Strips', '8 Strips', '16 Strips'],
        option2Name: 'Layout',
        option2Values: ['4-Frame Classic', '3-Frame Date Strip'],
        prefixes: ['Vintage', 'Custom', '4-Frame', 'Party', 'Classic'],
        editions: ['4-Strip Pack', '8-Strip Pack', '16-Strip Party Bundle', 'Bookmark Set'],
        primaryFile: FILE_PRINT_POLAROID,
        primaryFocus: { x: 0.64, y: 0.22, w: 0.34, h: 0.68 },
        secondaryFile: FILE_PRINT_POLAROID,
        collectionSlug: 'retro-photo-prints',
      },
      {
        name: 'Family Crossword Wall Tiles',
        productType: 'Wall Tiles',
        basePrice: 38,
        option1Name: 'Letter Count',
        option1Values: ['Up to 15 Tiles', 'Up to 30 Tiles'],
        option2Name: 'Material',
        option2Values: ['Natural Oak', 'Walnut Stain'],
        prefixes: ['Personalized', 'Natural Wood', 'Custom', 'Walnut Stain', 'Living Room'],
        editions: ['Up to 15 Letters', 'Up to 30 Letters', 'Family Name Set', 'Gift Set'],
        primaryFile: FILE_PRINT_TILES,
        primaryFocus: { x: 0.56, y: 0.12, w: 0.34, h: 0.54 },
        secondaryFile: FILE_PRINT_TILES,
        collectionSlug: 'wall-tiles-frames',
      },
      {
        name: 'Acrylic Bag & Lunchbox Name Tag',
        productType: 'Bag Tags',
        basePrice: 9,
        option1Name: 'Quantity',
        option1Values: ['1 Tag', '3-Pack Siblings'],
        option2Name: 'Color',
        option2Values: ['Clear Frost', 'Pastel Coral'],
        prefixes: ['Custom', 'Personalized', 'Waterproof', 'Clear Acrylic', 'Durable'],
        editions: ['Single Tag', '3-Pack Sibling Set', 'Backpack & Bottle Set'],
        primaryFile: FILE_PRINT_LABELS,
        primaryFocus: { x: 0.22, y: 0.26, w: 0.54, h: 0.44 },
        secondaryFile: FILE_PRINT_LABELS,
        collectionSlug: 'labels-tags-stickers',
      },
      {
        name: 'Mini Wallet Photo Cards',
        productType: 'Photo Prints',
        basePrice: 9,
        option1Name: 'Quantity',
        option1Values: ['8 Cards', '16 Cards'],
        option2Name: 'Finish',
        option2Values: ['Laminated Matte', 'High Gloss'],
        prefixes: ['Laminated', 'Custom', 'Pocket-Size', 'Glossy', 'Double-Sided'],
        editions: ['8-Card Pack', '16-Card Pack', 'Couple Wallet Set', 'Keepsake Pack'],
        primaryFile: FILE_PRINT_POLAROID,
        primaryFocus: { x: 0.02, y: 0.25, w: 0.42, h: 0.65 },
        secondaryFile: FILE_PRINT_POLAROID,
        collectionSlug: 'retro-photo-prints',
      },
      {
        name: 'Photo Memory Cushion Pillow',
        productType: 'Photo Gifts',
        basePrice: 26,
        option1Name: 'Size',
        option1Values: ['16x16"', '18x18"'],
        option2Name: 'Fabric',
        option2Values: ['Soft Velvet', 'Cotton Linen'],
        prefixes: ['Custom', 'Soft Velvet', 'Personalized', 'Cotton Linen', 'Cozy'],
        editions: ['16x16" Cushion', '18x18" Cushion', 'Sofa Gift Set'],
        primaryFile: FILE_PRINT_OVERVIEW,
        primaryFocus: { x: 0.45, y: 0.25, w: 0.50, h: 0.65 },
        secondaryFile: FILE_HOME_CANDLE,
        collectionSlug: 'magnets-mugs-cubes',
      },
      {
        name: 'Acrylic Desk Name Frame',
        productType: 'Name Frames',
        basePrice: 24,
        option1Name: 'Size',
        option1Values: ['5x7"', '8x10"'],
        option2Name: 'Stand',
        option2Values: ['Oak Wood Base', 'LED Warm Base'],
        prefixes: ['Custom', 'Laser-Printed', 'Personalized', 'Clear Acrylic', 'Minimalist'],
        editions: ['5x7" Oak Base', '8x10" Desk Plaque', 'LED Warm Stand'],
        primaryFile: FILE_PRINT_MUG_CUBE,
        primaryFocus: { x: 0.60, y: 0.14, w: 0.36, h: 0.72 },
        secondaryFile: FILE_PRINT_MUG_CUBE,
        allowFlip: true,
        collectionSlug: 'wall-tiles-frames',
      },
      {
        name: 'Die-Cut Vinyl Photo Sticker Sheet',
        productType: 'Stickers',
        basePrice: 8,
        option1Name: 'Sheets',
        option1Values: ['2 Sheets', '5 Sheets'],
        option2Name: 'Finish',
        option2Values: ['Matte Vinyl', 'Holographic'],
        prefixes: ['Waterproof', 'Custom', 'Matte Vinyl', 'Holographic', 'Kiss-Cut'],
        editions: ['2-Sheet Pack', '5-Sheet Pack', 'Laptop & Tumbler Bundle'],
        primaryFile: FILE_PRINT_LABELS,
        primaryFocus: { x: 0.68, y: 0.04, w: 0.31, h: 0.90 },
        secondaryFile: FILE_PRINT_LABELS,
        collectionSlug: 'labels-tags-stickers',
      },
    ],
  },
];

const COLLECTION_METADATA: Omit<DemoCollection, 'productCount'>[] = [
  // Fashion Boutique (5 collections)
  { id: 'col-outerwear-knitwear', slug: 'outerwear-knitwear', title: 'Outerwear & Knitwear', description: 'Heavyweight organic cotton fleece, wool overshirts, and merino knitwear.', category: 'Fashion', templateId: 'tpl-fashion-boutique', imagePath: IMG_FASHION_APPAREL },
  { id: 'col-tailored-essentials', slug: 'tailored-essentials', title: 'Tailored Essentials', description: 'Crisp Oxford shirting and relaxed pleated suiting trousers.', category: 'Fashion', templateId: 'tpl-fashion-boutique', imagePath: IMG_FASHION_APPAREL },
  { id: 'col-leather-goods', slug: 'leather-goods', title: 'Leather Goods', description: 'Full-grain vegetable-tanned crossbody bags and weekender totes.', category: 'Fashion', templateId: 'tpl-fashion-boutique', imagePath: IMG_FASHION_LEATHER },
  { id: 'col-minimalist-footwear', slug: 'minimalist-footwear', title: 'Minimalist Footwear', description: 'Portuguese-crafted suede court sneakers and Goodyear-welted loafers.', category: 'Fashion', templateId: 'tpl-fashion-boutique', imagePath: IMG_FASHION_LEATHER },
  { id: 'col-everyday-accessories', slug: 'everyday-accessories', title: 'Everyday Accessories', description: 'Fine-ribbed merino beanies, scarves, and seasonal wardrobe staples.', category: 'Fashion', templateId: 'tpl-fashion-boutique', imagePath: IMG_FASHION_APPAREL },

  // Electronics Store (4 collections)
  { id: 'col-studio-audio', slug: 'studio-audio', title: 'Studio Audio', description: 'Reference wireless ANC headphones, desktop DACs, and studio monitors.', category: 'Electronics', templateId: 'tpl-electronics-store', imagePath: IMG_ELECTRONICS },
  { id: 'col-desk-workspace', slug: 'desk-workspace', title: 'Desk & Workspace', description: 'CNC aluminum mechanical keyboards and high-speed Thunderbolt storage.', category: 'Electronics', templateId: 'tpl-electronics-store', imagePath: IMG_ELECTRONICS_DESK },
  { id: 'col-smart-accessories', slug: 'smart-accessories', title: 'Smart Accessories', description: 'Weighted magnetic charging stands and precision desk hardware.', category: 'Electronics', templateId: 'tpl-electronics-store', imagePath: IMG_ELECTRONICS_DESK },
  { id: 'col-portable-power', slug: 'portable-power', title: 'Portable Power', description: 'High-density GaN wall chargers and 100W USB-C PD power banks.', category: 'Electronics', templateId: 'tpl-electronics-store', imagePath: IMG_ELECTRONICS_DESK },

  // Furniture Store (4 collections)
  { id: 'col-seating-lounge', slug: 'seating-lounge', title: 'Seating & Lounge', description: 'Solid white oak lounge chairs and upholstered dining seating.', category: 'Furniture', templateId: 'tpl-furniture-store', imagePath: IMG_FURNITURE },
  { id: 'col-tables-desks', slug: 'tables-desks', title: 'Tables & Desks', description: 'Architectural trestle writing desks and honed travertine coffee tables.', category: 'Furniture', templateId: 'tpl-furniture-store', imagePath: IMG_FURNITURE },
  { id: 'col-architectural-lighting', slug: 'architectural-lighting', title: 'Architectural Lighting', description: 'Spun brass pendant lights and carved alabaster table lamps.', category: 'Furniture', templateId: 'tpl-furniture-store', imagePath: IMG_FURNITURE },
  { id: 'col-storage-shelving', slug: 'storage-shelving', title: 'Storage & Shelving', description: 'Modular oak credenzas and slatted media consoles.', category: 'Furniture', templateId: 'tpl-furniture-store', imagePath: IMG_FURNITURE },

  // Beauty Store (5 collections)
  { id: 'col-botanical-serums', slug: 'botanical-serums', title: 'Botanical Serums', description: 'Concentrated vitamin C elixirs and overnight squalane repair oils.', category: 'Beauty', templateId: 'tpl-beauty-store', imagePath: IMG_BEAUTY },
  { id: 'col-daily-cleansers', slug: 'daily-cleansers', title: 'Daily Cleansers', description: 'pH-balanced amino acid gel cleansers and enzyme polishes.', category: 'Beauty', templateId: 'tpl-beauty-store', imagePath: IMG_BEAUTY },
  { id: 'col-barrier-moisturizers', slug: 'barrier-moisturizers', title: 'Barrier Moisturizers', description: 'Ceramide-enriched hydrating creams and sheer mineral SPF fluids.', category: 'Beauty', templateId: 'tpl-beauty-store', imagePath: IMG_BEAUTY },
  { id: 'col-body-bath-rituals', slug: 'body-bath-rituals', title: 'Body & Bath Rituals', description: 'Hinoki wood botanical body washes and restorative hand balms.', category: 'Beauty', templateId: 'tpl-beauty-store', imagePath: IMG_BEAUTY },
  { id: 'col-grooming-hair', slug: 'grooming-hair', title: 'Grooming & Hair', description: 'Botanical scalp serums and daily hair conditioning essentials.', category: 'Beauty', templateId: 'tpl-beauty-store', imagePath: IMG_BEAUTY },

  // Home Decor Store (4 collections)
  { id: 'col-stoneware-vases', slug: 'stoneware-vases', title: 'Stoneware & Vases', description: 'Wheel-thrown speckled ceramic vessels and sculptural tabletop bowls.', category: 'Home Decor', templateId: 'tpl-home-decor-store', imagePath: IMG_HOME_DECOR },
  { id: 'col-artisanal-candles', slug: 'artisanal-candles', title: 'Artisanal Candles', description: 'Hand-poured pure beeswax pillars and botanical soy apothecary jars.', category: 'Home Decor', templateId: 'tpl-home-decor-store', imagePath: IMG_HOME_CANDLE },
  { id: 'col-belgian-linen-textiles', slug: 'belgian-linen-textiles', title: 'Belgian Linen Textiles', description: 'Stonewashed flax linen throws and loomed cushion covers.', category: 'Home Decor', templateId: 'tpl-home-decor-store', imagePath: IMG_HOME_CANDLE },
  { id: 'col-wall-table-accents', slug: 'wall-table-accents', title: 'Wall & Table Accents', description: 'Turned white oak trays and honed travertine architectural objects.', category: 'Home Decor', templateId: 'tpl-home-decor-store', imagePath: IMG_HOME_DECOR },

  // Custom Print & Photo Shop (4 collections)
  { id: 'col-retro-photo-prints', slug: 'retro-photo-prints', title: 'Retro & Photo Prints', description: 'Polaroid-style photo prints, photo booth strips, and laminated wallet photo cards.', category: 'Digital Print', templateId: 'tpl-digital-print-studio', imagePath: IMG_PRINT_POLAROID },
  { id: 'col-wall-tiles-frames', slug: 'wall-tiles-frames', title: 'Sticky Wall Tiles & Frames', description: 'Restickable photo wall tiles, hexagon grids, crossword tiles, and acrylic name frames.', category: 'Digital Print', templateId: 'tpl-digital-print-studio', imagePath: IMG_PRINT_TILES },
  { id: 'col-magnets-mugs-cubes', slug: 'magnets-mugs-cubes', title: 'Photo Magnets, Mugs & Cubes', description: 'Custom fridge magnets, ceramic photo mugs, rotating 6-photo cubes, and cushions.', category: 'Digital Print', templateId: 'tpl-digital-print-studio', imagePath: IMG_PRINT_MUG_CUBE },
  { id: 'col-labels-tags-stickers', slug: 'labels-tags-stickers', title: 'Name Labels, Tags & Stickers', description: 'Waterproof school name labels, personalized bag tags, and die-cut photo stickers.', category: 'Digital Print', templateId: 'tpl-digital-print-studio', imagePath: IMG_PRINT_LABELS },
];

const SERIES_NAMES = [
  'First Run',
  'Studio Series',
  'Archive Cut',
  'Atelier No. 2',
  'Core Line',
  'Gallery Line',
  'Craft Reserve',
  'Heritage Issue',
  'Modernist',
  'Signature',
  'Seasonal Drop',
  'Monograph',
  'Essential',
  'Select',
  'Foundry',
];

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildVariants(
  skuBase: string,
  basePrice: number,
  compareAtPrice: number | undefined,
  opt1: ProductOption,
  opt2: ProductOption,
  idx: number
): ProductVariant[] {
  const variants: ProductVariant[] = [];
  const v1List = opt1.values.slice(0, 3);
  const v2List = opt2.values.slice(0, 2);

  let varCounter = 1;
  for (const val1 of v1List) {
    for (const val2 of v2List) {
      const priceDelta = (varCounter - 1) * 2;
      const finalPrice = (basePrice + priceDelta).toFixed(2);
      variants.push({
        id: `${skuBase}-V${varCounter}`,
        title: `${val1} / ${val2}`,
        sku: `${skuBase}-${slugify(val1).toUpperCase().slice(0, 3)}-${slugify(val2).toUpperCase().slice(0, 3)}`,
        price: finalPrice,
        compareAtPrice: compareAtPrice ? (compareAtPrice + priceDelta).toFixed(2) : undefined,
        optionValues: {
          [opt1.name]: val1,
          [opt2.name]: val2,
        },
        inventoryQuantity: 15 + ((idx * 7 + varCounter * 5) % 45),
      });
      varCounter++;
    }
  }
  return variants;
}

export const PRODUCT_MEDIA_SPECS = new Map<string, ProductMediaSpec>();

function generateCatalog(): {
  products: DemoProduct[];
  collections: DemoCollection[];
  templates: StoreTemplate[];
} {
  const products: DemoProduct[] = [];
  PRODUCT_MEDIA_SPECS.clear();
  const usedTitles = new Set<string>();
  let globalIndex = 1;

  for (const bp of BLUEPRINTS) {
    for (let i = 0; i < bp.count; i++) {
      const nounSpec = bp.nouns[i % bp.nouns.length];
      const prefixPool = nounSpec.prefixes || bp.adjectives;
      const adj = prefixPool[(i + Math.floor(i / bp.nouns.length)) % prefixPool.length];
      const seriesPool = nounSpec.editions || bp.seriesNames || SERIES_NAMES;
      const series = seriesPool[Math.floor(i / bp.nouns.length) % seriesPool.length];
      const vendor = bp.vendors[(i * 3) % bp.vendors.length];
      const material = bp.materials[i % bp.materials.length];

      const numSuffix = Math.floor(i / (bp.nouns.length * prefixPool.length)) + 1;
      const baseTitle = `${adj} ${nounSpec.name}`;
      let title: string;
      if (bp.category === 'Digital Print') {
        // Pack size / format is real product information here, so it stays in the title.
        let design = numSuffix;
        title = `${baseTitle} (${series}${design > 1 ? ` · Design ${design}` : ''})`;
        while (usedTitles.has(title)) title = `${baseTitle} (${series} · Design ${++design})`;
      } else if (!usedTitles.has(baseTitle)) {
        // First product with this name gets the clean title.
        title = baseTitle;
      } else {
        // Repeats are told apart by a series name, then a number if that is taken too.
        title = `${baseTitle} — ${series}`;
        for (let n = 2; usedTitles.has(title); n++) title = `${baseTitle} — ${series} ${n}`;
      }
      usedTitles.add(baseTitle);
      usedTitles.add(title);
      const idNum = String(globalIndex).padStart(4, '0');
      const id = `demo-${bp.skuPrefix.toLowerCase()}-${idNum}`;
      const sku = `DD-${bp.skuPrefix}-${idNum}`;
      const handle = slugify(`${title}-${idNum}`);

      const priceJitter =
        bp.category === 'Digital Print'
          ? ((i * 3) % 10) - 2
          : ((i * 11) % 35) - 10;
      const minPrice = bp.category === 'Digital Print' ? 8 : 18;
      const price = Math.max(minPrice, Math.round(nounSpec.basePrice + priceJitter));
      const hasCompareAt = i % 3 === 0;
      const compareAtPrice = hasCompareAt ? Math.round(price * 1.2) : undefined;

      const opt1: ProductOption = {
        name: nounSpec.option1Name,
        values: nounSpec.option1Values.slice(0, 3),
      };
      const opt2: ProductOption = {
        name: nounSpec.option2Name,
        values: nounSpec.option2Values.slice(0, 2),
      };

      const variants = buildVariants(sku, price, compareAtPrice, opt1, opt2, i);

      // Every single product receives its own unique raster image URLs rendered deterministically
      PRODUCT_MEDIA_SPECS.set(id, {
        primaryFile: nounSpec.primaryFile || bp.defaultFile,
        secondaryFile: nounSpec.secondaryFile || bp.secondaryFile,
        primaryFocus: nounSpec.primaryFocus || FULL_FRAME,
        secondaryFocus: nounSpec.secondaryFocus || FULL_FRAME,
        allowFlip: nounSpec.allowFlip ?? bp.allowFlip ?? false,
        index: globalIndex,
      });
      const imagePaths = Array.from(
        { length: PRODUCT_IMAGE_SLOTS },
        (_, slot) => `/media/images/product/${productImageFilename(id, slot)}`
      );

      let description =
        `Crafted by ${vendor}, the ${title} features ${material} with clean finishing and durable everyday quality. ` +
        `Available in multiple ${opt1.name.toLowerCase()} and ${opt2.name.toLowerCase()} configurations for effortless gifting and home display.`;

      if (bp.category === 'Digital Print') {
        const typeDescMap: Record<string, string> = {
          'Photo Prints':
            `Printed on 300gsm acid-free archival lustre photo paper with rich color depth and crisp border framing. Ideal for travel albums, scrapbooks, desk pinboards, and thoughtful keepsake gifts.`,
          'Wall Tiles':
            `Lightweight photo wall tiles backed with damage-free 3M restickable adhesive that mounts smoothly on painted walls without nails or residue. Rearrange your gallery grid anytime.`,
          'Photo Magnets':
            `Vibrant high-gloss UV-coated magnets with full-bleed edge printing and strong magnetic backing for refrigerators, lockers, and magnetic office boards.`,
          'Photo Mugs':
            `Dishwasher- and microwave-safe ceramic mug featuring wrap-around fade-resistant sublimation photo printing and a comfortable C-handle grip.`,
          'Photo Cubes':
            `Six-sided crystal-clear photo display cube engineered for smooth rotation on desks, nightstands, and bookshelves—showcases six favorite memories in one compact frame.`,
          'Name Labels':
            `Waterproof, dishwasher-safe, and tear-resistant personalized vinyl labels designed for school bottles, lunchboxes, notebooks, and daycare gear.`,
          'Bag Tags':
            `Shatter-resistant custom acrylic tag with bold UV-printed personalization and a heavy-duty silicone loop for backpacks, lunch bags, and travel luggage.`,
          'Photo Gifts':
            `Soft, colorfast personalized keepsake crafted with crisp high-resolution dye-sublimation printing and durable everyday stitching.`,
          'Name Frames':
            `Optical-grade custom acrylic plaque precision-printed with personalized names and dates, paired with a minimalist tabletop display base.`,
          Stickers:
            `Weatherproof matte and glossy die-cut vinyl sticker sheets with sharp custom photo cutouts for laptops, tumblers, planners, and phone cases.`,
        };
        const specificCopy =
          typeDescMap[nounSpec.productType] ||
          `Custom printed to order by ${vendor} with crisp, fade-resistant color reproduction.`;
        description = `${title} by ${vendor}. ${specificCopy} Choose your preferred ${opt1.name.toLowerCase()} and ${opt2.name.toLowerCase()} option before adding to cart.`;
      }

      products.push({
        id,
        handle,
        title,
        description,
        price,
        compareAtPrice,
        category: bp.category,
        productType: nounSpec.productType,
        vendor,
        sku,
        options: [opt1, opt2],
        variants,
        imagePaths,
        tags: [
          bp.category.toLowerCase(),
          nounSpec.productType.toLowerCase(),
          slugify(vendor),
          series.toLowerCase(),
        ],
        status: i % 19 === 0 ? 'DRAFT' : 'ACTIVE',
        collectionSlugs: [nounSpec.collectionSlug],
      });

      globalIndex++;
    }
  }

  const templateConfigs: Array<{
    id: string;
    slug: string;
    name: string;
    category: CategoryName;
    description: string;
    targetProducts: number;
    targetCollections: number;
    coverImage: string;
    highlights: string[];
  }> = [
    {
      id: 'tpl-fashion-boutique',
      slug: 'fashion-boutique',
      name: 'Fashion Boutique',
      category: 'Fashion',
      description: 'Complete apparel, knitwear, leather goods, and footwear storefront ready for size/color swatches and lookbook collections.',
      targetProducts: 50,
      targetCollections: 5,
      coverImage: IMG_FASHION_APPAREL,
      highlights: ['50 curated apparel & leather products', '5 merchandising collections', 'Size & Color variant matrices', 'Studio lookbook photography'],
    },
    {
      id: 'tpl-electronics-store',
      slug: 'electronics-store',
      name: 'Electronics Store',
      category: 'Electronics',
      description: 'Precision audio hardware, workspace peripherals, and GaN power accessories with technical SKUs and finish options.',
      targetProducts: 40,
      targetCollections: 4,
      coverImage: IMG_ELECTRONICS,
      highlights: ['40 gadgets & audio devices', '4 technical collections', 'Finish, capacity & edition variants', 'Compare-at pricing enabled'],
    },
    {
      id: 'tpl-furniture-store',
      slug: 'furniture-store',
      name: 'Furniture Store',
      category: 'Furniture',
      description: 'Scandinavian oak seating, travertine tables, lighting, and modular storage pieces for high-ticket retail demos.',
      targetProducts: 35,
      targetCollections: 4,
      coverImage: IMG_FURNITURE,
      highlights: ['35 furniture & lighting pieces', '4 room-based collections', 'Wood & upholstery variant options', 'High-AOV catalog structure'],
    },
    {
      id: 'tpl-beauty-store',
      slug: 'beauty-store',
      name: 'Beauty Store',
      category: 'Beauty',
      description: 'Clinical-botanical skincare, serums, barrier moisturizers, and body rituals with volume and formula variants.',
      targetProducts: 45,
      targetCollections: 5,
      coverImage: IMG_BEAUTY,
      highlights: ['45 skincare & personal care items', '5 routine collections', 'Volume & formula variants', 'Clean apothecary descriptions'],
    },
    {
      id: 'tpl-home-decor-store',
      slug: 'home-decor-store',
      name: 'Home Decor Store',
      category: 'Home Decor',
      description: 'Hand-thrown stoneware vases, pure beeswax candles, Belgian linen textiles, and sculptural table accents.',
      targetProducts: 40,
      targetCollections: 4,
      coverImage: IMG_HOME_DECOR,
      highlights: ['40 decor, candle & linen items', '4 curated collections', 'Glaze, size & scent options', 'Warm editorial photography'],
    },
    {
      id: 'tpl-digital-print-studio',
      slug: 'digital-print-studio',
      name: 'Custom Photo & Print Shop',
      category: 'Digital Print',
      description: 'Retro Polaroid photo prints, restickable wall photo tiles, fridge magnets, photo mugs, rotating cubes, and waterproof name labels.',
      targetProducts: 40,
      targetCollections: 4,
      coverImage: IMG_DIGITAL_PRINT,
      highlights: ['40 personalized photo & print items', '4 realistic print-shop collections', 'Pack size, frame & finish variants', 'Authentic photo-gift studio imagery'],
    },
  ];

  const templates: StoreTemplate[] = templateConfigs.map((cfg) => {
    const catProducts = products.filter((p) => p.category === cfg.category);
    const tplCollections = COLLECTION_METADATA.filter((c) => c.templateId === cfg.id).slice(
      0,
      cfg.targetCollections
    );
    const selectedProducts = catProducts.slice(0, cfg.targetProducts);

    return {
      id: cfg.id,
      slug: cfg.slug,
      name: cfg.name,
      category: cfg.category,
      description: cfg.description,
      productCount: selectedProducts.length,
      collectionCount: tplCollections.length,
      coverImage: cfg.coverImage,
      highlights: cfg.highlights,
      collectionSlugs: tplCollections.map((c) => c.slug),
      productIds: selectedProducts.map((p) => p.id),
    };
  });

  const collections: DemoCollection[] = COLLECTION_METADATA.map((col) => {
    const tpl = templates.find((t) => t.id === col.templateId);
    const tplProdSet = new Set(tpl?.productIds || []);
    const matchingCount = products.filter(
      (p) => tplProdSet.has(p.id) && p.collectionSlugs.includes(col.slug)
    ).length;

    return {
      ...col,
      productCount: matchingCount,
    };
  });

  return { products, collections, templates };
}

export const CATALOG = generateCatalog();

export function getCatalogSummary() {
  return getCatalogSummaryFrom(CATALOG);
}
