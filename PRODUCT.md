# NatureCare Operations Console

<!-- impeccable:product-schema 1 -->

## Platform

web

## Scope

This record covers the existing Arabic operations console and its financial reporting extensions. Native marketer and captain apps retain their own platform constraints and permanent design reference; this record does not replace them.

## Users

NatureCare's owner and authorized administrative staff inspect orders, captain custody, money movements and their evidence. Section permissions distinguish read access from operations that request a new report.

## Product Purpose

Make the company's operations and financial responsibilities understandable and traceable. A matching total alone is insufficient when missing and excess source postings cancel one another.

## Operating Context

The established dashboard is Arabic RTL, with brand assets, shared tokens, tables, panels, filters, sheets, empty/error/loading states and server permissions. The permanent reference and docs/working-rules.ar.md remain authoritative. Louay requested daily custody reconciliation at04:00 Asia/Damascus on11December2026, following the prior custody audit.

## Capabilities and Constraints

Reports inspect source obligations, custody postings and operational balances. Saved snapshots retain their actual capture time and provenance. Currencies remain separate. Reporting never corrects or settles money. Historical preview inconsistencies must not be presented as production balances. No new marketer APK is authorized by this addition.

## Brand Commitments

Preserve NatureCare's existing names, Arabic voice, logo, palette, fonts and dashboard conventions. This is an extension of the operating interface, not a redesign.

## Evidence on Hand

Existing console-financial-statements.js, console.css, captain financial audit, immutable source ledgers, isolated database fixtures and browser acceptance harnesses. Production had a zero custody difference in the last reviewed snapshot; demonstration data must remain explicitly synthetic.

## Product Principles

- Every reported difference points to evidence.
- A failure or incomparable currency cannot become a green match.
- A stored report describes its capture time, not an invented historical cutoff.
- Report requests and financial operations have separate write paths.
