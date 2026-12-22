---
name: concordia-testing
description: Build and verify CONCORDIA on GlassFish.
---
For member access and live Gemini checks, set CONCORDIA_QA_MEMBER_FILE to a protected JSON file outside the repo with dedicated email and password fields. Run python tests/tan-glassfish.py against local GlassFish on 18380.
Use run.cmd -NoBrowser. Check api/health and real API responses. Use dedicated test identities with isolated data. Check positive, denied and retry paths. Avoid global publication or maintenance on shared data. Report test IDs and any residual records without credentials.
