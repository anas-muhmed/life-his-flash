-- Shared family numbers remain valid. The query still enforces facility scope.
CREATE INDEX patients_mobile_lookup_idx ON his.patients (mobile);
