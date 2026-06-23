---
name: cafeteria-rules
description: Guidelines and coding standards for developing the Cafeteria QR System.
---

# Cafeteria QR Development Rules

This skill provides the specific development guidelines, design systems, and patterns for the QR Cafeteria project.

## Project Structure
- **Backend (`/backend`)**: Express server and WebSocket handler (Socket.io) managing tables and orders.
- **Frontend (`/frontend`)**: React project with Vite, styled with a premium Glassmorphism theme in `index.css`.

## Data Models
Ensure to follow the structures defined in `proyecto_memoria.md` for:
- `Table`
- `Order`
- `MenuItem`

## WebSocket Events
Ensure real-time sync between client, kitchen, and counter using standard socket events.
