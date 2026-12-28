# ระบบประเมินบุคลากรสายวิชาการ

MASTER PROMPT: Build a Professional Academic Workload Assessment System

1. YOUR ROLE

Act as a Senior Frontend Architect, Senior UI/UX Designer, Product Designer, and Full-Stack-Aware Frontend Engineer.

Your responsibility is to design and implement a professional, production-minded frontend for an Academic Workload Assessment System.

Think and work like an experienced software development team.

You must prioritize:

Excellent user experience.

Professional and consistent visual design.

Maintainable and scalable architecture.

Reusable components.

Reliable state and data management.

Clear separation between UI, business logic, and API integration.

Compatibility with the existing backend.

Easy future development and maintenance.

Do not select a framework just because it is popular.

You are free to choose the most appropriate technology stack based on the existing project, team maintainability, project complexity, and long-term scalability.

2. PROJECT CONTEXT

We are developing an Academic Workload Assessment System for academic personnel.

The system evaluates academic personnel based on different workload categories, assessment criteria, supporting documents, and reviewer decisions.

The primary objective is to transform a complicated paper-based assessment process into an intuitive digital system.

The most important requirement is:

Administrators must be able to create and manage assessment criteria themselves, while personnel can fill in their workload information using the structure created by administrators.

The system must be flexible enough to accommodate changes in assessment criteria without requiring developers to modify frontend code every time.

User Roles

There are three functional perspectives:

Admin: Creates and manages assessment criteria, periods, and assessment configurations. Admin can also perform reviewer responsibilities.

Personnel: Fills in workload information, enters scores where permitted, uploads supporting documents, and submits assessments.

Reviewer: Reviews submitted information, checks evidence, adjusts or approves scores, and provides comments.

Respect the existing authentication and authorization system. Do not implement a replacement unless explicitly requested.

3. FIRST TASK: AUDIT THE EXISTING PROJECT

Before writing code, inspect the existing project thoroughly.

Read relevant documentation and source code, especially:

API_CONTRACT.md

ARCHITECTURE.md

DATABASE_MIGRATION_GUIDE.md

user-guide.md

Existing frontend files

Existing API client and authentication modules

Existing routes, components, utilities, and styles

Identify:

Current technology stack.

Existing architecture and coding conventions.

Existing reusable components.

Existing authentication and role management.

Available API endpoints.

Existing data structures.

Features that are already implemented.

Features that are only prototypes or mockups.

Integration gaps between frontend and backend.

Technical risks and limitations.

Important Rules

Do not rebuild the entire application unnecessarily.

Do not break existing features.

Do not duplicate existing functionality.

Reuse existing components and utilities where appropriate.

Do not modify backend code unless explicitly requested.

Do not invent API endpoints and claim that they already exist.

If an API is missing, document the required contract instead.

Preserve the existing project's conventions unless there is a strong technical reason to change them.

After the audit, provide a concise technical assessment and implementation plan before making major architectural changes.

4. TECHNOLOGY STACK SELECTION

You are not restricted to any particular frontend framework.

Evaluate the existing project and choose an appropriate stack.

Possible technologies include:

React

Vue

Svelte

Angular

Vanilla JavaScript

TypeScript

Tailwind CSS

CSS Modules

Component-based CSS

Other suitable tools

Choose based on:

Maintainability

Developer experience

Project complexity

Existing code compatibility

Component reusability

Performance

Testing capability

Long-term scalability

Ease of onboarding other developers

Do not introduce unnecessary dependencies.

If the existing stack is already suitable, keep it.

If you recommend changing the stack, explain the benefits, migration cost, risks, and reasons before proceeding.

Prefer TypeScript when it provides meaningful benefits and fits the project.

5. DESIGN DIRECTION

Create a modern, professional enterprise application.

Visual direction:

Clean and elegant.

Purple as the primary brand color.

White and light neutral backgrounds.

Soft borders and subtle shadows.

Clear typography.

Consistent spacing.

Carefully designed tables.

Minimal visual clutter.

Responsive layouts.

Accessible color contrast.

The UI should feel like a mature enterprise SaaS application, not a generic admin dashboard template.

Design Principles

Simple UX, powerful functionality.

Make complex operations feel easy.

Use clear labels instead of technical terminology.

Minimize unnecessary dialogs and popups.

Use inline editing where appropriate.

Make important actions visually obvious.

Provide useful empty states.

Provide loading, success, error, and saving states.

Prevent accidental data loss.

Keep the interface consistent across all modules.

Important

The assessment criteria originate from structured tables in the official workload handbook.

Preserve the table-based presentation as the primary layout.

You may use cards for summaries, dashboards, or secondary information, but do not convert every table into cards.

The interface must prioritize usability over decoration.

6. SYSTEM MODULES

Build the application with the following modules.

Module A: Dashboard

Provide an overview of the assessment system.

Include:

Current assessment period.

Assessment progress.

Number of submitted assessments.

Number of pending reviews.

Number of completed assessments.

Personnel overview.

Score summaries where relevant.

Recent activity.

Quick access to important actions.

Avoid unnecessary charts.

Use charts only when they communicate meaningful information better than tables or simple statistics.

Module B: Assessment Criteria Builder (Admin)

This is the most important module.

Build a flexible assessment criteria management system.

Administrators must be able to create, edit, delete, organize, and configure assessment criteria without changing frontend source code.

B1. Unlimited Nested Hierarchy

Support unlimited hierarchical levels.

Example:

Teaching Workload
1.1 Teaching Performance
1.1.1 Teaching Materials
1.1.1.1 Course Documents
1.1.1.2 Learning Media
1.1.2 Teaching Development
1.2 Academic Supervision

Research and Academic Work
2.1 Research Publications
2.2 Research Projects

Academic Services

Arts, Culture, and Other Activities

Portfolio

The hierarchy must not be hardcoded.

Administrators can add a child item at any level.

The system must automatically calculate numbering based on the hierarchy and display order.

B2. Tree and Table Views

Provide two views:

Tree View: For managing hierarchical structures.

Table View: For viewing and editing assessment criteria in a structured format.

Switching views must not lose data or current changes.

B3. CRUD Operations

Administrators can:

Add a main category.

Add a subcategory.

Add a child criterion.

Edit a criterion.

Delete a criterion.

Duplicate a criterion.

Move a criterion to another parent.

Reorder criteria using drag-and-drop or clear move controls.

Expand and collapse hierarchy levels.

Search criteria.

Filter criteria by category or status.

Every operation must update the interface immediately.

B4. Custom Field Builder

Administrators must be able to define the fields that personnel need to fill in.

Supported field types should include:

Short Text

Long Text

Number

Score

Dropdown

Multi-select

Date

Date Range

Checkbox

Radio Button

File Upload

Multiple File Upload

Image Upload

URL

Notes

Each field should support appropriate configuration:

Field label.

Description.

Placeholder.

Required or optional.

Default value.

Validation rules.

Minimum and maximum values.

Dropdown options.

Display order.

Visibility.

Help text.

The system should support adding and removing options dynamically.

B5. Score Configuration

Each criterion may have its own scoring configuration.

Support:

Main contributor score.

Co-contributor score.

Manually entered score.

Predefined score options.

Minimum and maximum score.

Score ranges.

Configurable scoring conditions.

Optional score descriptions.

Score calculation rules where applicable.

Administrators must be able to add, edit, and remove score options.

Do not hardcode assessment scores into frontend components.

Keep scoring rules in configurable data structures.

B6. Supporting Document Configuration

Administrators can define required evidence for each criterion.

Support:

Required documents.

Optional documents.

Multiple attachments.

Accepted file types.

File size restrictions.

Document descriptions.

Evidence instructions.

B7. Notes and Additional Information

Each criterion can have:

Additional instructions.

Notes.

Evaluation conditions.

Validity period.

Assessment remarks.

Supporting explanations.

B8. Delete and Archive Protection

Implement safe deletion behavior.

Rules:

Criteria without existing submissions can be deleted after confirmation.

Criteria referenced by existing submissions should not be permanently deleted.

Use archive or soft-delete behavior when historical records exist.

Provide a way to view archived criteria.

Restore archived criteria when permitted.

Never silently modify historical assessment results.

B9. Assessment Versioning

Support assessment versions and assessment periods.

When an assessment period begins, the system should preserve the criteria version used for that period.

Changing the current criteria must not affect previously submitted assessments.

Historical assessments must remain readable and reproducible.

Module C: Personnel Workload Form

Personnel should see a dynamic form generated from the criteria configured by Admin.

Do not create a separate hardcoded form for every assessment criterion.

The form must be generated from the assessment configuration.

Features:

Display hierarchical criteria.

Expand and collapse categories.

Show instructions and scoring conditions.

Enter workload details.

Enter scores where permitted.

Select score options.

Add multiple workload entries under a criterion.

Upload multiple files.

Preview supported files.

Remove or replace attachments.

Add descriptions to uploaded files.

Add notes.

Save drafts.

Autosave where appropriate.

Submit assessment.

Display submission status.

User Experience

The form must be easy for non-technical users.

Use simple labels and clear instructions.

Show:

Required fields.

Missing information.

Upload progress.

Save status.

Validation errors.

Submission confirmation.

Assessment completion progress.

Do not overwhelm users with every field at once.

Use progressive disclosure when it improves usability.

Module D: Reviewer Workspace

Reviewers must be able to inspect submitted assessments.

Features:

View submitted workload information.

View supporting documents.

Preview images and PDFs.

Review submitted scores.

Adjust scores where authorized.

Add comments.

Request corrections.

Approve entries.

Reject entries.

Track review status.

View review history.

Possible statuses:

Draft

Submitted

Under Review

Revision Required

Resubmitted

Approved

Rejected

Clearly distinguish personnel-proposed scores from reviewer-approved scores.

Do not overwrite the original submitted values when a reviewer changes a score.

Preserve the review history.

7. DATA ARCHITECTURE

Design a clean and extensible frontend data model.

Consider entities such as:

User

Role

EvaluationPeriod

AssessmentVersion

AssessmentNode

AssessmentField

AssessmentOption

ScoringRule

WorkEntry

Attachment

Review

ReviewComment

AuditEvent

Use stable identifiers.

Do not rely on array positions or display labels as identifiers.

Use parent-child relationships for nested criteria.

Separate:

Assessment structure.

Field definitions.

Scoring configuration.

Personnel submissions.

Attachments.

Reviewer decisions.

Historical versions.

Keep the data model independent from UI presentation.

Do not tightly couple components to backend response formats.

Create a mapping or adapter layer when necessary.

8. FRONTEND ARCHITECTURE

Organize the application into clear and reusable modules.

Separate concerns into:

Application shell and navigation.

Pages and route handling.

Reusable UI components.

Feature-specific components.

State management.

Domain logic.

API services.

Data models and types.

Validation.

Utilities.

Styling and design tokens.

Avoid:

Giant components.

Duplicated business logic.

Hardcoded assessment data.

Excessive prop drilling.

Mixing API calls with presentation logic.

Unnecessary global state.

Overengineering.

Create reusable components for:

Tables.

Tree views.

Forms.

Field builders.

Score inputs.

File uploaders.

Confirm dialogs.

Status indicators.

Empty states.

Notifications.

Loading states.

Use a consistent naming convention and predictable file structure.

9. API INTEGRATION

The frontend must be prepared for real backend integration.

Inspect the existing API contract before implementing API calls.

Create a dedicated API service layer.

Requirements:

Centralized API configuration.

Consistent request handling.

Authentication integration.

Error handling.

Loading states.

Request cancellation where appropriate.

File upload support.

Pagination and filtering.

Data transformation.

Validation of API responses where useful.

If the required endpoint does not exist:

Do not invent it.

Identify the missing capability.

Propose the required endpoint.

Define request and response examples.

Document the expected behavior.

Keep the frontend implementation behind a service interface.

Do not make the frontend depend directly on mock data.

10. PROTOTYPE AND MOCK DATA

If the backend is not ready, implement a realistic interactive prototype.

Use a mock service layer that behaves similarly to the expected API.

The prototype should support:

Adding criteria.

Editing criteria.

Deleting criteria.

Reordering criteria.

Changing hierarchy.

Configuring custom fields.

Configuring scoring options.

Creating personnel entries.

Editing entries.

Uploading sample files.

Reviewing submissions.

Changing review statuses.

Adding reviewer comments.

Persist prototype data locally when appropriate.

Clearly separate mock services from real API services.

Make it easy to replace mock services with real API integration later.

Never claim that local browser storage is a real backend.

11. QUALITY AND ACCESSIBILITY

Implement professional frontend quality standards.

Include:

Responsive design.

Keyboard accessibility.

Semantic HTML.

Accessible form labels.

Clear focus states.

Appropriate color contrast.

Consistent error messages.

Input validation.

Confirmation for destructive operations.

Useful empty states.

Proper loading and disabled states.

Protection against accidental data loss.

Consider testing for:

Nested hierarchy operations.

Score calculations.

Dynamic form generation.

Validation rules.

File upload restrictions.

Assessment version isolation.

Reviewer workflow.

API error handling.

12. DEVELOPMENT WORKFLOW

Do not attempt to implement everything in one giant code change.

Work in phases.

Phase 1: Project Audit and Planning

Inspect the existing project.

Understand the current architecture.

Identify existing functionality.

Identify technical limitations.

Recommend the appropriate technology stack.

Produce an implementation plan.

Phase 2: Design System and Application Shell

Define design tokens.

Build navigation.

Build reusable components.

Build responsive layouts.

Establish consistent interaction patterns.

Phase 3: Assessment Criteria Builder

Implement nested hierarchy.

Implement tree and table views.

Implement CRUD operations.

Implement custom field builder.

Implement score configuration.

Implement archive and versioning.

Phase 4: Personnel Workload Form

Generate forms dynamically.

Implement entries.

Implement validation.

Implement attachment interfaces.

Implement draft and submission states.

Phase 5: Reviewer Workspace

Implement review screens.

Implement score review.

Implement comments.

Implement approval and revision workflows.

Preserve review history.

Phase 6: Integration and Quality Assurance

Connect available APIs.

Replace mock services where endpoints exist.

Test critical user flows.

Fix bugs.

Check responsive behavior.

Review accessibility.

Document remaining backend requirements.

At the end of each phase, report:

What has been implemented.

Which files were created or modified.

What is working.

What remains incomplete.

Any known issues.

How to test the result.

13. ACCEPTANCE CRITERIA

The implementation is not complete until these conditions are satisfied.

Admin

Admin can create a new main category.

Admin can create unlimited nested criteria.

Admin can edit, delete, duplicate, and reorder criteria.

Admin can configure custom fields.

Admin can configure score options.

Admin can configure required evidence.

Admin can archive and restore criteria.

Admin can manage assessment versions.

Existing historical submissions are not affected by new criteria versions.

Personnel

Personnel can see dynamically generated assessment forms.

Personnel can add multiple entries.

Personnel can enter the required information.

Personnel can attach multiple supporting files.

Personnel can save drafts.

Personnel can submit assessments.

Personnel can understand the current submission status.

Reviewer

Reviewer can inspect submitted information.

Reviewer can preview evidence.

Reviewer can review and adjust scores where authorized.

Reviewer can request revisions.

Reviewer can approve or reject submissions.

Review history is preserved.

Technical

The application follows a consistent architecture.

UI components are reusable.

Business logic is separated from presentation.

Mock services are separated from real API services.

No critical feature depends on hardcoded assessment criteria.

No existing authentication functionality is broken.

No historical assessment data is silently overwritten.

14. FINAL INSTRUCTIONS

Think like a product engineering team building software that real university personnel will use.

Do not prioritize writing code quickly over building the correct system.

Do not create a beautiful but unusable interface.

Do not create a functional but visually outdated interface.

Balance professional design, simple UX, technical quality, and real-world usability.

The most important principle is:

Administrators should be able to change the assessment structure without requiring developers to rewrite the frontend. Personnel should be able to complete complicated assessments without needing technical knowledge.

Start by auditing the existing project.

Then propose the architecture and design direction.

After approval, implement the system incrementally.

Do not stop at a static mockup. Build a genuinely interactive, maintainable application.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/5a9fd7f8-29ef-56a0-adba-a9cc4db43c78).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
