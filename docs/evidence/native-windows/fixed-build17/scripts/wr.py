import os, sys, base64
sys.path.insert(0, '/tmp/pywinrm')
import winrm

# The VM test password is not stored in the repository. Set
# PENCRAFT_VM_WINRM_PASSWORD (and optionally PENCRAFT_VM_WINRM_USER /
# PENCRAFT_VM_WINRM_URL) in the environment before running this helper.
def session():
    password = os.environ.get('PENCRAFT_VM_WINRM_PASSWORD', '')
    if not password:
        raise SystemExit('Set PENCRAFT_VM_WINRM_PASSWORD to the test VM WinRM password.')
    user = os.environ.get('PENCRAFT_VM_WINRM_USER', 'tester')
    url = os.environ.get('PENCRAFT_VM_WINRM_URL', 'http://127.0.0.1:5985/wsman')
    return winrm.Session(url, auth=(user, password), transport='ntlm', read_timeout_sec=120, operation_timeout_sec=100)

def ps(script, s=None):
    s = s or session()
    r = s.run_ps(script)
    sys.stdout.write(r.std_out.decode('utf-8','replace'))
    if r.std_err: sys.stderr.write(r.std_err.decode('utf-8','replace'))
    return r.status_code
if __name__ == '__main__':
    code = ps(sys.argv[1])
    sys.exit(code)
