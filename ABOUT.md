---
documentationVersion: 1
visuallyjsVersion: 2
ready: true
---

# Sequence Diagram in Vue

Build interactive UML sequence diagrams with draggable participants, editable lifelines, synchronous and asynchronous messages, replies, self-calls, activation bars, combined fragments (alt/else, loop, opt and par), SVG/PNG/JPG export and Mermaid import/export.

> **For coding agents.** This guide explains how the starter works and where to make changes. If you already have it running, jump to [Architecture](#architecture).

## Architecture

App creates the graph model explicitly and gives [SequenceModel](src/sequence/sequence-model.js) a callback for obtaining the surface. This lets the palette, message tools and participant layout work with one set of lifelines.

`activeEdgeType` and `surfaceRef` are shallow refs. `createModelOptions` receives a callback that reads the current message type when a connection starts. The render and view options share `seq`.

## Project structure

- [App](src/App.jsx) composes the views and binds their inputs.
- [sequence/sequence-model.js](src/sequence/sequence-model.js) — `SequenceModel` coordinates the Vue model and surface for sequence operations.
- [Global styles](src/index.css) provide the entry point for the layout and theme.

## Initialisation

[main.jsx](src/main.jsx) installs `VisuallyJsPlugin` on the Vue app before mounting `App` on `root` in [index.html](index.html). [Vite](vite.config.js) compiles JSX with the Vue runtime. App receives `/dataset.json` as its URL. Serve the [sample](public/dataset.json) at the site root.

## Data model

The [sample dataset](public/dataset.json) includes these fields on its first node.

```json
{
  "id": "act-gw-1",
  "type": "activation",
  "group": "gateway",
  "x": 73,
  "y": 95
}
```

Participants are groups. An activation names its participant in `group` and stores its placement along the lifeline. Preserving that group id is essential when changing a participant label.

## Rendering

App passes the model returned by `newInstance` to `SurfaceComponent`. Each activation refers to a participant by group id. When a note introduces a participant before its creation, the Mermaid importer recognises the reserved `<<create>>` label on a dashed message.

## User interactions

Choose Reply in the message toolbar. The handler changes `activeEdgeType`. [model-options.js](src/model-options.js) uses the callback passed to `createModelOptions` to choose the type of the next connection. Existing messages retain their types.

## Custom functionality

The palette and view options share one `SequenceModel`. The palette’s `groupIdentifier` checks for `TYPE_PARTICIPANT`. After insertion, `onVertexAdded` calls `reorderParticipants` so the new lifeline joins the existing order.

## Extending the application

Set the initial `activeEdgeType` in [App](src/App.jsx) to another value from `MESSAGE_MODES`. Reload, check which button is selected and draw a message. Switch modes and compare the next message with the first one.

## Related documentation

See [Building a rich content app](https://visuallyjs.com/docs/apps/building-an-app?lib=vue) for component setup and [Adding interactivity](https://visuallyjs.com/docs/apps/adding-interactivity?lib=vue) for event handling.
