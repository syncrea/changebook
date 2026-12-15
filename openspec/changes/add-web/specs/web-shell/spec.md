## ADDED Requirements

### Requirement: Login with the passphrase

The web SHALL show a login page asking only the passphrase (the web's comments are signed "Owner"), SHALL go to
the page first asked for after a successful login, SHALL say when the passphrase was wrong or when too many attempts
were made (with the time to wait), and SHALL offer logging out, asking first when drafts would be left.

#### Scenario: A deep link before login

- **WHEN** a person opens `/c/hello-name/v/1?tab=changes` without a session and logs in
- **THEN** the page `/c/hello-name/v/1?tab=changes` opens

#### Scenario: Too many attempts

- **WHEN** the server answers 429 with `Retry-After: 600`
- **THEN** the login page says to try again in 10 minutes

### Requirement: The list of changes

The start page SHALL list the changes with title, repo and branch, status, latest version, author, last update and the
number of open threads, open ones first and newest update first, filterable by status and repo and searchable by text,
with the filters in the URL.

#### Scenario: Filtering

- **WHEN** the owner picks the status "approved" and the repo "origami"
- **THEN** the list shows only approved changes of origami and the URL holds both filters

### Requirement: The pages update themselves

The list and the change view SHALL update when the server announces new bundles, versions, status changes, thread
changes or reviews, and SHALL refetch what they show after the event stream reconnects.

#### Scenario: A new change while the list is open

- **WHEN** an agent publishes a new bundle
- **THEN** it appears in the open list without a reload

### Requirement: Every view is a link

The tab, the open reference in the context pane, the thread in view, the version and the comparison SHALL be in the
URL, and opening that URL SHALL show the same view; Back SHALL close the context pane before it leaves the page.

#### Scenario: Sending a view to an agent

- **WHEN** the owner copies the URL while the pane shows `patch:src/greet.ts#L4-L8` in version 2
- **THEN** opening that URL shows version 2 with that range open in the pane

### Requirement: Deleting a change

The change view SHALL offer deleting the change from its header menu through a confirmation dialog that names the
change, its versions and open threads, and enables deleting only after the change's id is typed. After deleting, the
web SHALL go to the list; other open views of that change SHALL say it was deleted.

#### Scenario: Deleting

- **WHEN** the owner chooses "Delete change…", types `hello-name` and confirms
- **THEN** the change is deleted, the list opens without it, and a toast says so

#### Scenario: Cancelling

- **WHEN** the owner opens the dialog and presses Esc
- **THEN** nothing is deleted
