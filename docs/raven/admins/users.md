---
description: Find and manage user accounts in the admin UI.
---

# Users

## Find a user

In the [admin UI](#admins:admin-ui), go to {gui}`Users`.
Search by name, username, or email, or filter by state. The header shows totals for users, site admins, and deleted accounts.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/raven/users--list.png
:label: users:list
:alt: The Users page, with a search field, state filters, and a table of users with their organization, role and status.
:align: center

The {gui}`Users` page.
```

## User states

```{list-table}
:header-rows: 1

* - State
  - Meaning
* - **Active**
  - A normal account.
* - **Site admin**
  - Can manage the whole server. See [](#admins:roles).
* - **Moderated**
  - A restricted account. It can't create publications.
* - **Deleted**
  - The account was deleted. See [](./account-deletion.md).
```

% TODO: explain what else the Moderated state does and how an account gets there (ties to STACKS-663).

## A user's page

Open a user to see their publications, comments, and organizations.
This helps when someone asks why they can't publish, or when you review an account for spam.

Click edit to change:

- **Email**
- **ORCID iD**
- **Email verified**: mark an email as verified if the user can't receive the verification email.

To change someone's organizations or roles, use the [organization's page](#admins:members).
