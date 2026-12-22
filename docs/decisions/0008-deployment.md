# 0008: Deployment

Status: accepted

## Context

The app goes live on Vercel. It shares one Supabase project with where-to-play. The reasons for Vercel Hobby, one project for the client and the server, the `iad1` region and the transaction pooler are in where-to-play's `docs/decisions/0006-deployment.md`. They apply here too.

## Decision

- **GitHub Actions deploys, not Vercel's Git integration.** The deploy workflow runs after CI passes on `main`. `vercel.json` turns the Git deploys off.
- **Migrate first.** The workflow migrates the database, then builds and deploys. New code never goes live before its migration.
- **A migration must work with the code that is still live.** The old code runs until the deploy ends.
- **No preview deploys.** They would use the production database.
- **No health check workflow.** The daily health check of where-to-play keeps the shared Supabase project active.
- **Migrations use `bg_shortlist_migrations.__drizzle_migrations`.** They do not touch the migration history of where-to-play.

## Consequences

- CI runs on every push and cancels an older run of the same branch. Two fast merges to `main` give one deploy that has both.
- A rollback in Vercel does not undo a migration.
- [deployment.md](../deployment.md) lists the one-time setup.
