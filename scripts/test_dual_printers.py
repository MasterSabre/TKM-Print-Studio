import unittest,tempfile
from pathlib import Path
from dual_printers import *
class Fake:
    def __init__(self):
        self.ds=[Device("ZEBRAP","USB001","111",True),Device("ZEBRAG","USB002","222",True,True)]
        self.s={d.serial:dict(connected=True,windowsPending=0,remaining=0,bufferedFormats=0,paused=False,headOpen=False,paperOut=False,ribbonOut=False,bufferFull=False,odometer=100) for d in self.ds}
        self.p={d.serial:dict(speed="6") for d in self.ds};self.w=[];self.level="none"
    def discover(self):return self.ds
    def status(self,d):return self.s[d.serial]
    def read_profile(self,d):return self.p[d.serial]
    def apply(self,d,cmd,desired):self.w.append(d.serial);self.p[d.serial]=desired.copy()
    def password_level(self,d):return self.level
    def set_pin(self,d,pin):self.level="all"
class Test(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.f=Fake();self.file=Path(self.tmp.name)/"state.json";self.c=Controller(self.f,self.file)
        self.c.assign("P","ZEBRAP","111",True);self.c.assign("G","ZEBRAG","222",True,True)
    def tearDown(self):self.tmp.cleanup()
    def test_auth(self):
        with self.assertRaises(PermissionError):self.c.assign("P","ZEBRAP","111",False)
        with self.assertRaises(PermissionError):self.c.change_pin("P","5678","5678",False)
    def test_photo(self):
        data=profile_commands(PHOTO);self.assertIn(b"18.9",data);self.assertIn(b"^ML3048",data);self.assertIn(b'"832"',data)
    def test_route(self):
        self.assertEqual(self.c.begin("G",2).name,"ZEBRAG")
        self.assertEqual(self.c.begin("P",1).name,"ZEBRAP")
    def test_no_fallback(self):
        self.f.ds=self.f.ds[:1]
        with self.assertRaises(ValueError):self.c.begin("G",2)
    def test_swapped_serial(self):
        self.f.ds[1]=Device("ZEBRAG","USB002","999",True,True)
        with self.assertRaises(ValueError):self.c.begin("G",1)
    def test_queue_empty_not_proof(self):
        self.c.begin("G",2);self.c.poll();self.c.poll();self.assertFalse(self.f.w)
    def test_pending(self):
        self.c.begin("G",2);s=self.f.s["222"];s.update(odometer=102,remaining=1);self.c.poll();self.assertFalse(self.f.w)
        s.update(remaining=0,windowsPending=1);self.c.poll();self.assertFalse(self.f.w)
        s.update(windowsPending=0,paused=True);self.c.poll();self.assertFalse(self.f.w)
        s.update(paused=False);self.c.poll();self.assertFalse(self.f.w);self.c.poll();self.assertEqual(self.f.w,["222"])
        self.assertEqual(self.f.p["222"],PHOTO);self.assertFalse(self.c.state["pending"])
    def test_restart(self):
        self.c.begin("P",1);self.f.s["111"]["odometer"]=101;c=Controller(self.f,self.file);c.poll();c.poll();self.assertEqual(self.f.w,["111"])
    def test_no_reassign_pending(self):
        self.c.begin("P",1)
        with self.assertRaises(ValueError):self.c.assign("P","ZEBRAP","111",True)
    def test_cancel_reconcile(self):
        self.c.begin('G',3); self.f.s['222']['odometer']=101
        with self.assertRaises(PermissionError):self.c.reconcile('G',False,True)
        self.c.reconcile('G',True,True);self.c.poll();self.c.poll();self.assertEqual(self.f.w,['222'])
    def test_pin(self):
        with self.assertRaises(ValueError):self.c.change_pin("G","1234","1234",True)
        self.assertTrue(self.c.change_pin("G","5678","5678",True))
        self.assertNotIn("5678",self.file.read_text())
    def test_capability(self):
        self.f.level=""
        with self.assertRaises(ValueError):self.c.change_pin("G","5678","5678",True)
    def test_cutter(self):
        with self.assertRaises(ValueError):self.c.assign("G","ZEBRAG","222",True,False)
    def test_unverified_readback(self):
        self.c.begin("G",1);self.f.s["222"]["odometer"]=101;self.f.apply=lambda *args:None
        self.c.poll();self.c.poll();self.assertIn("222",self.c.state["pending"])
if __name__=="__main__":unittest.main(verbosity=2)
