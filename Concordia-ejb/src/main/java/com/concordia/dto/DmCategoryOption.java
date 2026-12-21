// File: DmCategoryOption.java
// Purpose: Return a public category choice.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.dto;

/**
 * Return a public category choice.
 *
 * @param id persistent category identifier
 * @param name display name
 * @author Group 04
 * @version 1.0
 */
public record DmCategoryOption(Integer id, String name) {
}
