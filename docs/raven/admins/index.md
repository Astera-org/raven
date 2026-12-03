---
description: Manage organizations, users, publications, and DOI metadata.
---

# Administrator guide

(admins:admin-ui)=
The admin UI is a web app for managing a Raven server: its organizations, users, publications, and DOI metadata.
Admins log in with their usual username or email and password.

(admins:roles)=
**Site admins** manage the whole server. They create organizations, manage all users, and see unlisted organizations. Site admins can also create publications.
**Organization admins** manage the settings and members of their own organizations. They can also **edit and release any publication attached to their organization**, so give the role to people who should have editorial access.
See [](#concepts:permissions) for the full rules.

Tasks that need database access, like deleting a user account, are in the deployer guide.

:::{listing}
:source: toc
:display: list
:::
