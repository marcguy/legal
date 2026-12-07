# Legal Case Management

ServiceNow scoped application `x_2326424_legal_0`.

- Repository: https://github.com/marcguy/legal
- Instance-linked branch: `sn_instances/dev494121`
- Application metadata: `852601f30ffc5750a5226dd530d1b2bd/`
- Local checkout: `/Users/marc.guy/Documents/legal`

## Local editing and instance sync

1. Commit outstanding Studio changes to GitHub before editing locally.
2. Start from a clean checkout, then run `git pull --ff-only`.
3. Edit the existing XML records, preserving record identity, scope and XML structure.
4. Run `python3 scripts/validate_metadata.py` and review `git diff --check` and `git diff`.
5. Commit and push to `sn_instances/dev494121`.
6. In the Legal application in Studio, select **Source Control > Apply Remote Changes** (or the equivalent Pull changes action). Resolve any outstanding local instance changes first.
7. Review import/upgrade messages and test the changed behaviour on the dev instance, including with a non-admin user.
8. If Studio normalizes metadata or you make further instance edits, commit them from Studio and pull locally before continuing.

The first setup commit changes only repository tooling and documentation. Pull it in Studio to verify connectivity; it intentionally makes no application behaviour changes. A later small metadata change must be tested separately to verify external XML import.

## External-edit validation

ServiceNow supports external XML edits and validates/sanitizes imported files when their checksum differs. Strict checksum enforcement (`glide.source_control.checksum_required=true`) can block external edits. Check the effective property on the dev instance; the documented default is false. Do not invent or recalculate the generated checksum, or disable unrelated validation.

Local validation checks XML well-formedness, the configured application path, and app identity. It does not replace ServiceNow schema validation, dependency checks, ACL testing or runtime tests. This is a traditional XML application, not a Fluent SDK project; no SDK build/deploy is required for this Git workflow.

Official references:
- https://www.servicenow.com/docs/r/zurich/application-development/servicenow-studio-classic/source-control-integration.html
- https://www.servicenow.com/docs/r/platform-administration/r_AvailableSystemProperties.html

Never commit credentials, tokens, client files or live case data. This repository is public.

## Practice features

See [features/README.md](features/README.md) for the new workflows, deployment checks, existing-record considerations and validation commands. Run `python3 features/build_release.py` after changing feature source to render native XML with stable instance-generated identities.

For the UK/EMEA employment-law barrister roster, skills, fee agreements, instructions and bookings, see [features/COUNSEL.md](features/COUNSEL.md).
