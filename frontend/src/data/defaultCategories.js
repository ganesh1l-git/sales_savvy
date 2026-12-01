export const DEFAULT_CATEGORIES = [
  { categoryId: 17, categoryName: '2 Wheelers' },
  { categoryId: 10, categoryName: 'Appliances' },
  { categoryId: 13, categoryName: 'Auto Accessories' },
  { categoryId: 8, categoryName: 'Beauty' },
  { categoryId: 16, categoryName: 'Books' },
  { categoryId: 4, categoryName: 'Books & Stationery' },
  { categoryId: 1, categoryName: 'Electronics' },
  { categoryId: 6, categoryName: 'Fashion' },
  { categoryId: 2, categoryName: 'Fashion & Apparel' },
  { categoryId: 12, categoryName: 'Food & Health' },
  { categoryId: 15, categoryName: 'Furniture' },
  { categoryId: 5, categoryName: 'Health & Fitness' },
  { categoryId: 9, categoryName: 'Home' },
  { categoryId: 3, categoryName: 'Home & Kitchen' },
  { categoryId: 7, categoryName: 'Mobiles' },
  { categoryId: 14, categoryName: 'Sports & Fitness' },
  { categoryId: 11, categoryName: 'Toys, baby' },
];

export const DEFAULT_CATEGORY_MAP = new Map(
  DEFAULT_CATEGORIES.map((c) => [Number(c.categoryId), c.categoryName])
);
