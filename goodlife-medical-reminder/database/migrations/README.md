# Migrations

`../schema.sql` is the current full schema (version 1.0). It drops and recreates all tables.

When the schema changes after real data exists, add a numbered file here instead of editing
`schema.sql` only, e.g. `002_add_patient_language.sql`, containing `ALTER TABLE ...` statements,
and apply it with:

```
C:\xampp\mysql\bin\mysql.exe -u root goodlife_medical_reminder < database\migrations\002_add_patient_language.sql
```

Then update `schema.sql` so new installations get the same structure.
