# Kanban Project

## Business Requirements

- A project management web app built around Kanban boards
- Sign-in required. Seeded admin account: username `userid`, password `password`
- Admins manage users: create, promote/demote, reset password, delete
- Each user has any number of boards; the owner can share a board with other users (members)
- Boards start with 5 columns; columns can be added, renamed, reordered, and deleted
- Cards have a title, details, priority, due date, assignee (a board member), and comments
- Drag and drop to move cards; search and filter cards by text, priority, and assignee
- Users can change their display name and password
- The priority is a slick, professional, gorgeous UI/UX
- The app opens with dummy data: the admin owns two seeded boards

## Technical Details

- Implemented as a modern NextJS app, client rendered
- The NextJS app should be created in a subdirectory `frontend`
- Persistence through a small FastAPI + SQLite backend in a subdirectory `backend`
- Cookie sessions; passwords hashed with scrypt (Python stdlib)
- Use popular libraries
- As simple as possible but with an elegant UI

## Color Scheme

- Accent Yellow: `#ecad0a` - accent lines, highlights
- Blue Primary: `#209dd7` - links, key sections
- Purple Secondary: `#753991` - submit buttons, important actions
- Dark Navy: `#032147` - main headings
- Gray Text: `#888888` - supporting text, labels

## Strategy

1. Write plan with success criteria for each phase to be checked off. Include project scaffolding, including .gitignore, and rigorous unit testing.
2. Execute the plan ensuring all critiera are met
3. Carry out extensive integration testing with Playwright or similar, fixing defects
4. Only complete when the MVP is finished and tested, with the server running and ready for the user

## Coding standards

1. Use latest versions of libraries and idiomatic approaches as of today
2. Keep it simple - NEVER over-engineer, ALWAYS simplify, NO unnecessary defensive programming. No extra features - focus on simplicity.
3. Be concise. Keep README minimal. IMPORTANT: no emojis ever
