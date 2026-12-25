import sys, base64
sys.path.insert(0, '/tmp/pywinrm')
import winrm
def session():
    return winrm.Session('http://127.0.0.1:5985/wsman', auth=('tester','PencraftTest2026!'), transport='ntlm', read_timeout_sec=120, operation_timeout_sec=100)
def ps(script, s=None):
    s = s or session()
    r = s.run_ps(script)
    sys.stdout.write(r.std_out.decode('utf-8','replace'))
    if r.std_err: sys.stderr.write(r.std_err.decode('utf-8','replace'))
    return r.status_code
if __name__ == '__main__':
    code = ps(sys.argv[1])
    sys.exit(code)
