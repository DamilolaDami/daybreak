---
"@daybreak/desktop": patch
---

Fix sales report parsing for zero-value rows without currencies, amounts without leading zeroes, whitespace and trailing empty TSV columns. Name invalid fields in safe errors while withholding report values, and continue rejecting nonzero money without a currency.
