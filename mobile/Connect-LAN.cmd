@echo off
ssh -t -o BatchMode=yes -o HostKeyAlias=lbzpi -o UpdateHostKeys=no -o StrictHostKeyChecking=yes lbzpi@lbzpi "~/.local/bin/telemono lan"
pause
