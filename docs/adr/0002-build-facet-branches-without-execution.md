# Keep facet branches separate from executable queries

Ordinary pipeline branches can be consumed independently, while every branch of a facet must contribute stages to one parent command. Share stage construction with executable queries and expose only an allowlist of stage methods inside a facet. Giving a callback an ordinary query would also give it a cursor and session of its own.

Two branches can have identical fields. Check each returned builder against its callback’s identity at runtime so a captured branch cannot supply the wrong stages even when TypeScript accepts its shape.
