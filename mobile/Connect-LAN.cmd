@echo off
ssh -t -o BatchMode=yes -o HostKeyAlias=lbzpi -o UpdateHostKeys=no -o StrictHostKeyChecking=yes lbzpi@192.168.0.105 "~/.local/bin/telemono lan"
pause
