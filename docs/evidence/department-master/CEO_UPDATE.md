# CEO update · Department Master

Department Master now saves to PostgreSQL through the original LIFE HIS Administration interface. IT administrators can add, search, edit and change the status of departments within their own facility. Each change records who made it and keeps the previous and new values. PostgreSQL rejects unsafe mappings and deactivation of departments that still have staff assignments.

We verified the original and connected screens in Chrome at matching desktop and smaller viewports. The demo uses synthetic data and is running separately on [port 4176](http://127.0.0.1:4176/#admin). Services per department and some older master fields show Pending until the hospital supplies the correct mappings. The original HTML and the existing demo databases were preserved. This delivery stops at Department Master.
