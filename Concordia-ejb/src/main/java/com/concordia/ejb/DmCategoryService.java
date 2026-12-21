// File: DmCategoryService.java
// Purpose: Read active event categories.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.ejb;

import com.concordia.dto.DmCategoryOption;
import jakarta.ejb.Stateless;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.List;

/**
 * Read active event categories.
 *
 * @author Group 04
 * @version 1.0
 */
@Stateless
public class DmCategoryService {

    @PersistenceContext(unitName = "ConcordiaPU")
    private EntityManager entityManager;

    /**
     * Find the categories available to new listings.
     *
     * @return active choices in display order
     */
    public List<DmCategoryOption> findActiveCategories() {
        String query = "SELECT NEW com.concordia.dto.DmCategoryOption("
                + "c.categoryId, c.categoryName) FROM DmEventCategory c "
                + "WHERE c.isActive = TRUE ORDER BY c.categoryName";
        return entityManager.createQuery(query, DmCategoryOption.class)
                .getResultList();
    }
}
