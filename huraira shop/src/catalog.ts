export const ASSET_BASE = 'https://reel-ref-try-the-look.vercel.app/assets';
export const SHOP_HOST = 'nike-makknzjs.myshopify.com';
export const SECTION_SUFFIX = 'template--28035983671601__the_runway_wdM8BG';
export const SECTION_ID = `Runway-${SECTION_SUFFIX}`;
export const STORAGE_KEY = 'runway-styling-bag-v3';
export const CATALOG_SOURCE = `https://${SHOP_HOST}/pages/runway`;

export interface Variant {
  id: number;
  a: boolean;
  o: string[];
}

export interface ProductItem {
  id: string;
  name: string;
  vendor: string;
  type: string;
  price: number;
  image: string;
  thumbWidth: number;
  thumbHeight: number;
  sheetWidth: number;
  sheetHeight: number;
  optionLegend: string;
  sizes: string[];
  variants: Variant[];
  url: string;
}

export interface CatalogLook {
  name: string;
  description: string;
  image: string;
  products: string[];
}

export interface LookPin {
  n: number;
  productId: string;
  left: string;
  top: string;
}

export interface LookPiece {
  n: number;
  productId: string;
  tag?: string;
}

export interface RunwayLookConfig {
  index: number;
  num: string;
  key: string;
  name: string;
  description: string;
  modelSrc640: string;
  modelSrc1080: string;
  piecesLabel: string;
  pieces: LookPiece[];
  pins: LookPin[];
  bundleOriginal: string;
  bundlePrice: string;
}

export interface CatalogJSON {
  source: string;
  looks: CatalogLook[];
  items: Array<{
    id: string;
    name: string;
    type: string;
    price: number;
    image: string;
    sizes: string[];
    variants: Variant[];
    url: string;
  }>;
}

export const PRODUCTS: ProductItem[] = [
  {
    id: 'tatum-5-orbit-copy',
    name: 'Air Jordan 12 Retro',
    vendor: 'Footwear',
    type: 'From the original lookbook',
    price: 14900,
    image: `${ASSET_BASE}/source-tatum-5-orbit-copy.webp`,
    thumbWidth: 400,
    thumbHeight: 400,
    sheetWidth: 160,
    sheetHeight: 160,
    optionLegend: 'Shoe size',
    sizes: ['40', '41', '42', '43', '44', '45', '46'],
    variants: [
      { id: 57015167025457, a: true, o: ['40'] },
      { id: 57015167058225, a: true, o: ['41'] },
      { id: 57015167090993, a: true, o: ['42'] },
      { id: 57015167123761, a: true, o: ['43'] },
      { id: 57015167156529, a: true, o: ['44'] },
      { id: 57015167189297, a: true, o: ['45'] },
      { id: 57015167222065, a: true, o: ['46'] },
    ],
    url: `https://${SHOP_HOST}/products/tatum-5-orbit-copy`,
  },
  {
    id: 'tshirt',
    name: 'Tshirt',
    vendor: 'Apparel',
    type: 'From the original lookbook',
    price: 19900,
    image: `${ASSET_BASE}/source-tshirt.webp`,
    thumbWidth: 400,
    thumbHeight: 563,
    sheetWidth: 160,
    sheetHeight: 225,
    optionLegend: 'Size',
    sizes: ['S', 'L', 'M', 'XL'],
    variants: [
      { id: 56835911582001, a: true, o: ['S'] },
      { id: 56835911614769, a: true, o: ['L'] },
      { id: 56835911647537, a: true, o: ['M'] },
      { id: 56835911680305, a: true, o: ['XL'] },
    ],
    url: `https://${SHOP_HOST}/products/tshirt`,
  },
  {
    id: 'sweatshirt',
    name: 'Sweatshirt',
    vendor: 'Apparel',
    type: 'From the original lookbook',
    price: 19900,
    image: `${ASSET_BASE}/source-sweatshirt.webp`,
    thumbWidth: 400,
    thumbHeight: 581,
    sheetWidth: 160,
    sheetHeight: 232,
    optionLegend: 'Size',
    sizes: ['S', 'L', 'M', 'XL'],
    variants: [
      { id: 56835806396721, a: true, o: ['S'] },
      { id: 56835806429489, a: true, o: ['L'] },
      { id: 56835806462257, a: true, o: ['M'] },
      { id: 56835806495025, a: true, o: ['XL'] },
    ],
    url: `https://${SHOP_HOST}/products/sweatshirt`,
  },
  {
    id: 'tatum-5-orbit',
    name: 'Tatum 5 Orbit',
    vendor: 'Footwear',
    type: 'From the original lookbook',
    price: 14900,
    image: `${ASSET_BASE}/source-tatum-5-orbit.webp`,
    thumbWidth: 400,
    thumbHeight: 400,
    sheetWidth: 160,
    sheetHeight: 160,
    optionLegend: 'Shoe size',
    sizes: ['40', '41', '42', '43', '44', '45', '46'],
    variants: [
      { id: 57015166730545, a: true, o: ['40'] },
      { id: 57015166763313, a: true, o: ['41'] },
      { id: 57015166796081, a: true, o: ['42'] },
      { id: 57015166828849, a: true, o: ['43'] },
      { id: 57015166861617, a: true, o: ['44'] },
      { id: 57015166894385, a: true, o: ['45'] },
      { id: 57015166927153, a: true, o: ['46'] },
    ],
    url: `https://${SHOP_HOST}/products/tatum-5-orbit`,
  },
  {
    id: 'hoodie-black',
    name: 'Hoodie Black',
    vendor: 'Apparel',
    type: 'From the original lookbook',
    price: 19900,
    image: `${ASSET_BASE}/source-hoodie-black.webp`,
    thumbWidth: 400,
    thumbHeight: 536,
    sheetWidth: 160,
    sheetHeight: 214,
    optionLegend: 'Size',
    sizes: ['S', 'L', 'M', 'XL'],
    variants: [
      { id: 56836251681073, a: true, o: ['S'] },
      { id: 56836251713841, a: true, o: ['L'] },
      { id: 56836251746609, a: true, o: ['M'] },
      { id: 56836251779377, a: true, o: ['XL'] },
    ],
    url: `https://${SHOP_HOST}/products/hoodie-black`,
  },
  {
    id: 'sweatshirt-plus',
    name: 'Sweatshirt Plus',
    vendor: 'Apparel',
    type: 'From the original lookbook',
    price: 19900,
    image: `${ASSET_BASE}/source-sweatshirt-plus.webp`,
    thumbWidth: 400,
    thumbHeight: 610,
    sheetWidth: 160,
    sheetHeight: 244,
    optionLegend: 'Size',
    sizes: ['S', 'L', 'M', 'XL'],
    variants: [
      { id: 56836143743281, a: true, o: ['S'] },
      { id: 56836143776049, a: true, o: ['L'] },
      { id: 56836143808817, a: true, o: ['M'] },
      { id: 56836143841585, a: true, o: ['XL'] },
    ],
    url: `https://${SHOP_HOST}/products/sweatshirt-plus`,
  },
  {
    id: 'hoodie',
    name: 'Hoodie',
    vendor: 'Apparel',
    type: 'From the original lookbook',
    price: 19900,
    image: `${ASSET_BASE}/source-hoodie.webp`,
    thumbWidth: 400,
    thumbHeight: 555,
    sheetWidth: 160,
    sheetHeight: 222,
    optionLegend: 'Size',
    sizes: ['S', 'L', 'M', 'XL'],
    variants: [
      { id: 56836002185521, a: true, o: ['S'] },
      { id: 56836002218289, a: true, o: ['L'] },
      { id: 56836002251057, a: true, o: ['M'] },
      { id: 56836002283825, a: true, o: ['XL'] },
    ],
    url: `https://${SHOP_HOST}/products/hoodie`,
  },
  {
    id: 'air-jordan-12-retro-copy',
    name: 'Luka 5',
    vendor: 'Footwear',
    type: 'From the original lookbook',
    price: 14900,
    image: `${ASSET_BASE}/source-air-jordan-12-retro-copy.webp`,
    thumbWidth: 400,
    thumbHeight: 400,
    sheetWidth: 160,
    sheetHeight: 160,
    optionLegend: 'Shoe size',
    sizes: ['40', '41', '42', '43', '44', '45', '46'],
    variants: [
      { id: 57015176364337, a: true, o: ['40'] },
      { id: 57015176397105, a: true, o: ['41'] },
      { id: 57015176429873, a: true, o: ['42'] },
      { id: 57015176462641, a: true, o: ['43'] },
      { id: 57015176495409, a: true, o: ['44'] },
      { id: 57015176528177, a: true, o: ['45'] },
      { id: 57015176560945, a: true, o: ['46'] },
    ],
    url: `https://${SHOP_HOST}/products/air-jordan-12-retro-copy`,
  },
];

export const PRODUCT_MAP: Record<string, ProductItem> = Object.fromEntries(
  PRODUCTS.map((p) => [p.id, p]),
);

export const LOOKS: RunwayLookConfig[] = [
  {
    index: 0,
    num: '01',
    key: 'bndthK',
    name: 'The City Edit',
    description: 'A charcoal knit and easy denim.',
    modelSrc640: `${ASSET_BASE}/model-1-640.webp`,
    modelSrc1080: `${ASSET_BASE}/original-look-1.webp`,
    piecesLabel: '3 pieces',
    pieces: [
      { n: 1, productId: 'tatum-5-orbit-copy' },
      { n: 2, productId: 'tshirt' },
      { n: 3, productId: 'sweatshirt' },
    ],
    pins: [
      { n: 1, productId: 'tatum-5-orbit-copy', left: '47%', top: '27%' },
      { n: 2, productId: 'tshirt', left: '48%', top: '58%' },
      { n: 3, productId: 'sweatshirt', left: '45%', top: '96%' },
    ],
    bundleOriginal: '৳54,700',
    bundlePrice: '৳49,230',
  },
  {
    index: 1,
    num: '02',
    key: 'XckgG6',
    name: 'Gallery Opening',
    description: 'A clean white tee and relaxed denim.',
    modelSrc640: `${ASSET_BASE}/model-5-640.webp`,
    modelSrc1080: `${ASSET_BASE}/original-look-5.webp`,
    piecesLabel: '3 pieces',
    pieces: [
      { n: 1, productId: 'tatum-5-orbit' },
      { n: 2, productId: 'hoodie-black', tag: 'New' },
      { n: 3, productId: 'tshirt' },
    ],
    pins: [
      { n: 1, productId: 'tatum-5-orbit', left: '50%', top: '28%' },
      { n: 2, productId: 'hoodie-black', left: '48%', top: '58%' },
      { n: 3, productId: 'tshirt', left: '45%', top: '88%' },
    ],
    bundleOriginal: '৳54,700',
    bundlePrice: '৳49,230',
  },
  {
    index: 2,
    num: '03',
    key: 'rLfAhC',
    name: 'Gallery Opening',
    description: 'Olive knitwear. A grounded palette.',
    modelSrc640: `${ASSET_BASE}/model-4-640.webp`,
    modelSrc1080: `${ASSET_BASE}/original-look-4.webp`,
    piecesLabel: '3 pieces',
    pieces: [
      { n: 1, productId: 'sweatshirt-plus' },
      { n: 2, productId: 'tatum-5-orbit', tag: 'New' },
      { n: 3, productId: 'tshirt' },
    ],
    pins: [
      { n: 1, productId: 'sweatshirt-plus', left: '50%', top: '28%' },
      { n: 2, productId: 'tatum-5-orbit', left: '48%', top: '58%' },
      { n: 3, productId: 'tshirt', left: '45%', top: '88%' },
    ],
    bundleOriginal: '৳54,700',
    bundlePrice: '৳49,230',
  },
  {
    index: 3,
    num: '04',
    key: 'FKg67q',
    name: 'Studio Day',
    description: 'Black, white and laid-back denim.',
    modelSrc640: `${ASSET_BASE}/model-6-640.webp`,
    modelSrc1080: `${ASSET_BASE}/original-look-6.webp`,
    piecesLabel: '3 pieces',
    pieces: [
      { n: 1, productId: 'hoodie-black' },
      { n: 2, productId: 'tatum-5-orbit-copy' },
      { n: 3, productId: 'tshirt' },
    ],
    pins: [
      { n: 1, productId: 'hoodie-black', left: '50%', top: '28%' },
      { n: 2, productId: 'tatum-5-orbit-copy', left: '48%', top: '58%' },
      { n: 3, productId: 'tshirt', left: '45%', top: '88%' },
    ],
    bundleOriginal: '৳54,700',
    bundlePrice: '৳49,230',
  },
  {
    index: 4,
    num: '05',
    key: '8KREEE',
    name: 'Studio Day',
    description: 'Burgundy layers. A tailored perspective.',
    modelSrc640: `${ASSET_BASE}/model-3-640.webp`,
    modelSrc1080: `${ASSET_BASE}/original-look-3.webp`,
    piecesLabel: '3 pieces',
    pieces: [
      { n: 1, productId: 'sweatshirt' },
      { n: 2, productId: 'tatum-5-orbit' },
      { n: 3, productId: 'tshirt' },
    ],
    pins: [
      { n: 1, productId: 'sweatshirt', left: '50%', top: '28%' },
      { n: 2, productId: 'tatum-5-orbit', left: '48%', top: '58%' },
      { n: 3, productId: 'tshirt', left: '45%', top: '88%' },
    ],
    bundleOriginal: '৳54,700',
    bundlePrice: '৳49,230',
  },
  {
    index: 5,
    num: '06',
    key: 'N3bfm9',
    name: 'Studio Day',
    description: 'A grey crew and your favourite denim.',
    modelSrc640: `${ASSET_BASE}/model-2-640.webp`,
    modelSrc1080: `${ASSET_BASE}/original-look-2.webp`,
    piecesLabel: '3 pieces',
    pieces: [
      { n: 1, productId: 'hoodie' },
      { n: 2, productId: 'air-jordan-12-retro-copy' },
      { n: 3, productId: 'tshirt' },
    ],
    pins: [
      { n: 1, productId: 'hoodie', left: '50%', top: '28%' },
      { n: 2, productId: 'air-jordan-12-retro-copy', left: '48%', top: '58%' },
      { n: 3, productId: 'tshirt', left: '45%', top: '88%' },
    ],
    bundleOriginal: '৳54,700',
    bundlePrice: '৳49,230',
  },
];

export const NATIVE_CATALOG: CatalogJSON = {
  source: CATALOG_SOURCE,
  looks: LOOKS.map((l) => ({
    name: l.name,
    description: l.description,
    image: l.modelSrc640,
    products: l.pieces.map((p) => p.productId),
  })),
  items: PRODUCTS.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    price: p.price,
    image: p.image,
    sizes: p.sizes,
    variants: p.variants,
    url: p.url,
  })),
};
