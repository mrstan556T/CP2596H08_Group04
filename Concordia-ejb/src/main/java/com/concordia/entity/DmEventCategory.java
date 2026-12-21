// File: DmEventCategory.java
// Purpose: Map event categories from Form 06.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Map event categories from Form 06.
 *
 * @author Group 04
 * @version 1.0
 */
@Entity
@Table(name = "EventCategories")
public class DmEventCategory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "CategoryID")
    private Integer categoryId;

    @Column(name = "CategoryName", length = 80, nullable = false,
            unique = true)
    private String categoryName;

    @Column(name = "Description", length = 255)
    private String description;

    @Column(name = "IsActive", nullable = false)
    private boolean isActive = true;

    /**
     * Get the persistent category identifier.
     *
     * @return database identity
     */
    public Integer getCategoryId() {
        return categoryId;
    }

    /**
     * Get the public label.
     *
     * @return category name
     */
    public String getCategoryName() {
        return categoryName;
    }

    /**
     * Get the optional summary.
     *
     * @return description or null
     */
    public String getDescription() {
        return description;
    }

    /**
     * Check eligibility for new listings.
     *
     * @return true if the category is selectable
     */
    public boolean isActive() {
        return isActive;
    }
}
