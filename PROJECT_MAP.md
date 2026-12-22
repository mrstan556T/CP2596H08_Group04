# CONCORDIA map
- run.cmd → tools/Start-Concordia.ps1 → Maven EAR → GlassFish 8, http://127.0.0.1:18380/concordia/
- Concordia-war/src/main/webapp/resources/js/ contains app.js (routes), gateway.js (POST api/v1), feature modules and ui.js. Java entry is QtApiServlet.
- Concordia-ejb/src/main/java/com/concordia/ejb/ contains QtApplication (session and routing), Identity, Accounts, Events, Booking, EventChanges, Finance, Refunds, Rewards, Records, Reports, Assistant, Media, Db and QtMaintenance.
- config/*.example.properties documents keys. Local credentials stay ignored. Tests live in tests/. Never run bootstrap against shared SQL.
- [H08](https://docs.google.com/document/d/1hbTCnhuNF6xONtTo4dY2VbG7yIA_h920XP6WFEtJsao/edit) · [Form 09](https://docs.google.com/document/d/1Gae7k3pofAkGNcc7XXuVmO6pXkxeLolA/edit)
