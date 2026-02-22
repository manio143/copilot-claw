Spawn two sub-agents in parallel:

1. Agent "readme-reader": Read README.md and summarize the project in 2 sentences.
2. Agent "structure-analyzer": Use list_files with recursive=true on the src/ directory and report how many top-level modules there are.

Wait for both to complete using sessions_status with wait=true, then combine their findings into a brief summary.