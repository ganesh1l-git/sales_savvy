import { describe, it, expect, beforeEach } from 'vitest';
import { normalizeProduct, productService, clearProductCache } from '../services/productService';

describe('productService optimizations', () => {
  beforeEach(() => {
    clearProductCache();
  });

  it('upgrades insecure Flipkart HTTP image URLs to HTTPS and deduplicates images', () => {
    const raw = {
      product_id: 61,
      product_name: 'Samsung Galaxy F06 5G',
      price: '15499.00',
      stock_quantity: 32,
      sub_category: 'Flagship 5G',
      category_id: 7,
      product_images: [
        { image_url: 'http://rukmini1.flixcart.com/image/600/600/sample.jpeg?q=80' },
        { image_url: 'http://rukmini1.flixcart.com/image/600/600/sample.jpeg?q=80' },
      ],
    };

    const normalized = normalizeProduct(raw);
    expect(normalized.categoryName).toBe('Mobiles');
    expect(normalized.imageUrl).toBe('https://rukmini1.flixcart.com/image/600/600/sample.jpeg?q=80');
    expect(normalized.imageUrls).toHaveLength(1);
  });

  it('paginates, filters, and sorts products cleanly via getProductsPage', async () => {
    const page0 = await productService.getProductsPage({
      page: 0,
      size: 12,
      sortBy: 'featured',
    });

    expect(page0.content).toHaveLength(12);
    expect(page0.totalElements).toBeGreaterThan(100);
    expect(page0.number).toBe(0);
    expect(page0.size).toBe(12);

    const mobilesPage = await productService.getProductsPage({
      page: 0,
      size: 10,
      categoryId: 7,
      subCategory: 'flagship 5g',
      sortBy: 'price-low',
    });

    expect(mobilesPage.content.length).toBeGreaterThan(0);
    expect(mobilesPage.content.length).toBeLessThanOrEqual(10);
    for (let i = 1; i < mobilesPage.content.length; i += 1) {
      expect(mobilesPage.content[i].price).toBeGreaterThanOrEqual(mobilesPage.content[i - 1].price);
    }
  });
});
