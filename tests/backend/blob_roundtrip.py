import subprocess,os,sys,time,uuid,socket,base64,datetime,pathlib,requests
from azure.storage.blob import BlobServiceClient,generate_container_sas,ContainerSasPermissions
from azure.core.credentials import AzureNamedKeyCredential
with socket.socket() as s:
 s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
name='qa-'+uuid.uuid4().hex
secret=base64.b64encode(os.urandom(48)).decode()
script=pathlib.Path(sys.argv[2])
proc=subprocess.Popen(['node',str(script),'--inMemoryPersistence','--silent','--disableTelemetry','--blobHost','127.0.0.1','--blobPort',str(port)],env=dict(os.environ,AZURITE_ACCOUNTS='localqa:'+secret),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
try:
 for _ in range(60):
  try:
   with socket.create_connection(('127.0.0.1',port),.2):break
  except OSError:time.sleep(.2)
 base='http://127.0.0.1:'+str(port)+'/localqa'
 svc=BlobServiceClient(base,credential=AzureNamedKeyCredential('localqa',secret),api_version='2023-11-03',retry_total=0)
 svc.create_container(name)
 tok=generate_container_sas(account_name='localqa',container_name=name,account_key=secret,permission=ContainerSasPermissions(read=True,create=True,write=True),expiry=datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(minutes=10))
 target=base+'/'+name+'/media/'+uuid.uuid4().hex+'.jpeg'
 code=subprocess.run(['java','-cp',sys.argv[1],'com.concordia.ejb.BlobRoundTrip'],env=dict(os.environ,ISOLATED_BLOB_URL=target+'?'+tok)).returncode
 if code:raise RuntimeError()
 if requests.get(target,timeout=3,allow_redirects=False).status_code not in (403,404):raise RuntimeError()
 print('CHECK Anonymous read denied')
except Exception as e:
 print('FAIL',type(e).__name__);sys.exit(1)
finally:
 proc.terminate();proc.wait()
