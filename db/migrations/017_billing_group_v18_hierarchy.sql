-- Owner requested restoration of the v18 Billing Group parent selection.
-- Preserve existing groups, history and all common hierarchy protections.
ALTER TABLE his.administration_groups
  DROP CONSTRAINT administration_group_billing_root;
