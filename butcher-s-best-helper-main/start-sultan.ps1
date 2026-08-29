$projRoot = "C:\Users\CHARCUTERIE SULTAN\Documents\butcher-s-best-helper-main (2) (1)\butcher-s-best-helper-main\butcher-s-best-helper-main"

# Démarrage du backend Hono (port 8787)
Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/k npm run start" `
  -WorkingDirectory "$projRoot\backend" `
  -WindowStyle Minimized

# Laisser le backend démarrer avant le frontend
Start-Sleep -Seconds 4

# Démarrage du frontend Vite (port 8080)
Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/k npm run dev" `
  -WorkingDirectory $projRoot `
  -WindowStyle Minimized
