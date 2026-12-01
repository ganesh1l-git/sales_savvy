import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { productService } from '../services/productService';
import { DEFAULT_CATEGORIES } from '../data/defaultCategories';
import { ProductCard } from '../components/ProductCard';
import { CategoryHeaderBar } from '../components/CategoryHeaderBar';
import { Search, X, SlidersHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';

const CATALOG_PAGE_SIZE = 24;

export const ProductListPage = () => {
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';
  const initialCategory = searchParams.get('category') || 'all';
  const initialSubCategory = searchParams.get('subCategory') || null;

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [products, setProducts] = useState([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(0);

  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [selectedCategoryName, setSelectedCategoryName] = useState(initialCategory);
  const [selectedSubCategory, setSelectedSubCategory] = useState(initialSubCategory);
  const [sortBy, setSortBy] = useState('newest');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  // Sync URL query changes (e.g., navbar search)
  useEffect(() => {
    const urlSearch = searchParams.get('search') || '';
    setSearchTerm(urlSearch);
    setDebouncedSearch(urlSearch);
    setPage(0);
  }, [searchParams]);

  // Fetch Categories once
  useEffect(() => {
    let active = true;
    productService.getCategories()
      .then((cats) => {
        if (active && Array.isArray(cats) && cats.length > 0) {
          setCategories(cats);
        }
      })
      .catch((err) => {
        console.error('Error fetching categories:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Debounce typed search input without delaying initial mount
  useEffect(() => {
    if (searchTerm === debouncedSearch) return undefined;
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm, debouncedSearch]);

  // Primitive categoryId prevents redundant fetches when categories load
  const selectedCategoryId = useMemo(() => {
    if (!selectedCategoryName || selectedCategoryName === 'all') return null;
    const match = categories.find(
      (c) => c.categoryName.toLowerCase() === selectedCategoryName.toLowerCase()
    );
    return match ? match.categoryId : null;
  }, [selectedCategoryName, categories]);

  // Fetch paginated products from Supabase/API whenever filters or page change
  useEffect(() => {
    let active = true;
    const fetchProducts = async () => {
      try {
        setLoading(true);
        const pageData = await productService.getProductsPage({
          page,
          size: CATALOG_PAGE_SIZE,
          categoryId: selectedCategoryId,
          subCategory: selectedSubCategory,
          search: debouncedSearch,
          inStockOnly,
          sortBy,
        });

        if (!active) return;
        setProducts(pageData.content || []);
        setTotalElements(pageData.totalElements ?? (pageData.content || []).length);
        setTotalPages(pageData.totalPages || 1);
      } catch (err) {
        console.error('Error fetching products:', err);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchProducts();
    return () => {
      active = false;
    };
  }, [selectedCategoryId, selectedSubCategory, debouncedSearch, inStockOnly, sortBy, page]);

  const handleCategoryChange = (catName) => {
    setSelectedCategoryName(catName);
    setSelectedSubCategory(null);
    setPage(0);
  };

  const handleSubCategoryChange = (subCat) => {
    setSelectedSubCategory(subCat);
    setPage(0);
  };

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div style={{ minHeight: '85vh', paddingBottom: '60px' }}>
      {/* 1. Category Bar & Subcategories at top */}
      <CategoryHeaderBar
        selectedCategory={selectedCategoryName}
        onSelectCategory={handleCategoryChange}
        selectedSubCategory={selectedSubCategory}
        onSelectSubCategory={handleSubCategoryChange}
      />

      <div className="container" style={{ padding: '36px 20px' }}>
        <div style={{ marginBottom: '28px' }}>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.5px' }}>
            Product Catalog
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>
            Showing {products.length} of {totalElements} verified SMB inventory products
            {selectedSubCategory && <strong> in {selectedSubCategory}</strong>}
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: '32px', alignItems: 'start' }}>
          {/* Sidebar Filters */}
          <aside className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px', fontWeight: 700 }}>
              <SlidersHorizontal size={18} color="var(--primary)" /> Filters
            </div>

            {/* Search in sidebar */}
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Search Keywords</label>
              <div style={{ position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="form-control"
                  style={{ paddingLeft: '36px', fontSize: '0.85rem' }}
                  placeholder="Search products..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <button
                    onClick={() => {
                      setSearchTerm('');
                      setDebouncedSearch('');
                      setPage(0);
                    }}
                    style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Categories */}
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Department</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <button
                  onClick={() => handleCategoryChange('all')}
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.85rem',
                    fontWeight: selectedCategoryName === 'all' ? 700 : 500,
                    background: selectedCategoryName === 'all' ? 'var(--primary-light)' : 'transparent',
                    color: selectedCategoryName === 'all' ? 'var(--primary)' : 'var(--text-main)',
                    border: 'none',
                    cursor: 'pointer'
                  }}
                >
                  All Categories
                </button>

                {categories.map((c) => (
                  <button
                    key={c.categoryId}
                    onClick={() => handleCategoryChange(c.categoryName)}
                    style={{
                      textAlign: 'left',
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.85rem',
                      fontWeight: selectedCategoryName === c.categoryName ? 700 : 500,
                      background: selectedCategoryName === c.categoryName ? 'var(--primary-light)' : 'transparent',
                      color: selectedCategoryName === c.categoryName ? 'var(--primary)' : 'var(--text-main)',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {c.categoryName}
                  </button>
                ))}
              </div>
            </div>

            {/* In Stock Filter */}
            <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => {
                    setInStockOnly(e.target.checked);
                    setPage(0);
                  }}
                />
                In Stock Only
              </label>
            </div>

            {/* Active Subcategory Pill */}
            {selectedSubCategory && (
              <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
                  Active Subcategory:
                </span>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'var(--primary-light)',
                  color: 'var(--primary)',
                  padding: '5px 12px',
                  borderRadius: '980px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  border: '1px solid rgba(0, 113, 227, 0.2)'
                }}>
                  <span>{selectedSubCategory}</span>
                  <button
                    onClick={() => handleSubCategoryChange(null)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)' }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
          </aside>

          {/* Main Product Listing */}
          <main>
            {/* Header Toolbar */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '20px',
              padding: '12px 18px',
              background: 'var(--bg-card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-color)'
            }}>
              <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Showing <strong>{products.length}</strong> of <strong>{totalElements}</strong> items
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>Sort by:</label>
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setPage(0);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-color)',
                    fontSize: '0.85rem',
                    background: '#fff'
                  }}
                >
                  <option value="newest">Newest Arrivals</option>
                  <option value="featured">Featured First</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="name">Product Name (A-Z)</option>
                </select>
              </div>
            </div>

            {/* Products Grid */}
            {loading ? (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '300px' }}>
                <div className="spinner"></div>
              </div>
            ) : products.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '60px 20px' }}>
                <p style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>No products match your filter criteria.</p>
                <button
                  onClick={() => {
                    setSelectedCategoryName('all');
                    setSelectedSubCategory(null);
                    setSearchTerm('');
                    setDebouncedSearch('');
                    setInStockOnly(false);
                    setPage(0);
                  }}
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: '14px' }}
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid-cols-3">
                  {products.map((p) => (
                    <ProductCard key={p.productId} product={p} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <div style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: '12px',
                    marginTop: '36px'
                  }}>
                    <button
                      onClick={() => handlePageChange(page - 1)}
                      disabled={page === 0}
                      className="btn btn-secondary btn-sm"
                    >
                      <ChevronLeft size={16} /> Previous
                    </button>
                    <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-main)' }}>
                      Page {page + 1} of {totalPages}
                    </span>
                    <button
                      onClick={() => handlePageChange(page + 1)}
                      disabled={page + 1 >= totalPages}
                      className="btn btn-secondary btn-sm"
                    >
                      Next <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
