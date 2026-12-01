package com.sales.savvy.repository;

import com.sales.savvy.entity.Product;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProductRepository extends JpaRepository<Product, Long> {
    @Override
    @EntityGraph(attributePaths = {"category"})
    Page<Product> findAll(Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findByCategoryCategoryId(Long categoryId, Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findByNameContainingIgnoreCase(String name, Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findByCategoryCategoryIdAndNameContainingIgnoreCase(Long categoryId, String name, Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findBySubCategoryIgnoreCase(String subCategory, Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findByCategoryCategoryIdAndSubCategoryIgnoreCase(Long categoryId, String subCategory, Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findByCategoryCategoryIdAndSubCategoryIgnoreCaseAndNameContainingIgnoreCase(Long categoryId, String subCategory, String name, Pageable pageable);

    @EntityGraph(attributePaths = {"category"})
    Page<Product> findBySubCategoryIgnoreCaseAndNameContainingIgnoreCase(String subCategory, String name, Pageable pageable);

    List<Product> findByCategoryCategoryId(Long categoryId);
    List<Product> findByNameContainingIgnoreCase(String name);

    @Query("SELECT DISTINCT p FROM Product p LEFT JOIN FETCH p.category LEFT JOIN FETCH p.images " +
           "WHERE (:categoryId IS NULL OR p.category.categoryId = :categoryId) " +
           "AND (:subCategory IS NULL OR LOWER(p.subCategory) = LOWER(:subCategory)) " +
           "AND (:search IS NULL OR LOWER(p.name) LIKE LOWER(CONCAT('%', :search, '%')) " +
           "     OR LOWER(COALESCE(p.description, '')) LIKE LOWER(CONCAT('%', :search, '%'))) " +
           "ORDER BY p.productId ASC")
    List<Product> findAllFilteredWithRelations(
            @Param("categoryId") Long categoryId,
            @Param("subCategory") String subCategory,
            @Param("search") String search
    );

    @Query("SELECT p FROM Product p LEFT JOIN FETCH p.category LEFT JOIN FETCH p.images WHERE p.productId = :id")
    Optional<Product> findByIdWithDetails(@Param("id") Long id);

    @Query("SELECT p FROM Product p LEFT JOIN FETCH p.images WHERE p.productId = :id")
    Product findByIdWithImages(@Param("id") Long id);
}
