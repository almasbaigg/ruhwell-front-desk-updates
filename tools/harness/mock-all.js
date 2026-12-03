module.exports = (ipc) => { require('/tmp/harness/mock-email.js')(ipc); require('/tmp/harness/mock-fax.js')(ipc); require('/tmp/harness/mock-portal.js')(ipc); };
