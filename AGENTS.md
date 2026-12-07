# Legal application editing instructions

This repository contains traditional ServiceNow source-control XML, scope `x_2326424_legal_0`. It is independent of the Taxis Fluent project.

- Read README.md before changes. Application path is specified by sn_source_control.properties.
- Preserve existing sys_ids, record names, scope, dictionary identities and XML serialization. Never fabricate new sys_ids; obtain new metadata record identities from the instance.
- Do not migrate to Fluent or use the Taxis build/deploy workflow unless requested.
- Do not remove tables, fields, records or ACLs as incidental cleanup.
- Do not hand-edit checksum.txt or regenerate checksums locally.
- Before committing, run `python3 scripts/validate_metadata.py` and `git diff --check`, review the diff, and run checks appropriate to changed scripts.
- The linked branch is sn_instances/dev494121. Pushes to other branches are not pulled automatically by this instance.
- Avoid overlapping Studio/local edits. Pull with --ff-only before work; never force-push over instance commits.
- For a source-control pull, use Studio Apply Remote Changes and inspect import messages. Never claim deployment success from a Git push alone.
- Repository-only tooling/documentation belongs outside the application metadata directory so it is ignored by instance import.
- Never commit secrets, credentials or live client/case data.
