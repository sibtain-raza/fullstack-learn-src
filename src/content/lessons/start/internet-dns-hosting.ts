import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const internetDnsHosting: LessonSource = {
  id: 'internet-dns-hosting',
  title: 'Addresses, DNS and where code runs',
  level: 'Beginner',
  summary:
    'How a name becomes an address, why DNS changes take time, what a port is, and what "hosting" means once your code is a running process and not a folder of static files.',
  objectives: [
    'Explain IP addresses, ports and why `localhost:8080` works',
    'Trace a DNS lookup through its servers and predict the effect of a TTL',
    'Compare the main ways to host a backend process',
  ],
  sections: [
    {
      heading: 'Addresses and ports',
      paragraphs: [
        'Every machine on a network has an **IP address**, such as `203.0.113.10` (IPv4) or `2001:db8::10` (IPv6). An address gets a packet to the right machine. It does not say which program on that machine should receive it, and a server usually runs several: a web server, a database, an SSH daemon.',
        'That is what a **port** is for: a number from 0 to 65535 that identifies one listening program. A connection is always to an address **and** a port. By convention HTTPS uses 443 and HTTP uses 80, which is why you never type them. Postgres listens on 5432, Redis on 6379, and Spring Boot on 8080 unless you change it. Only one process can listen on a given port at a time. If you start your app twice, the second one fails with "Port 8080 was already in use". That message is not about your code; a process is still holding the port.',
        '`localhost` is a name for the address `127.0.0.1`, which always means "this same machine". Traffic to it never leaves your computer. There is a related detail that causes real confusion later: a server chooses which address to **listen** on. Listening on `127.0.0.1` accepts connections only from the same machine. Listening on `0.0.0.0` accepts them from anywhere. A service that works on your laptop and is unreachable inside a container is very often listening on `127.0.0.1`.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `# Which process is holding port 8080?
lsof -i :8080
# COMMAND   PID   USER   ...  NAME
# java    41822   you    ...  TCP *:8080 (LISTEN)

kill 41822            # ask it to stop; then start your app again`,
        },
      ],
    },
    {
      heading: 'DNS: turning a name into an address',
      paragraphs: [
        'People use names; networks use addresses. The **Domain Name System** is the lookup between them. It is not one big table. It is a tree of servers, each of which knows a little and knows who to ask next. Names are read right to left: in `api.example.com`, `com` is the top-level domain, `example.com` is a domain someone registered, and `api` is a name the owner of that domain created.',
        'Your computer does not walk the tree itself. It asks a **resolver** (run by your ISP, your company, or a public one such as 1.1.1.1), and the resolver does the walking and remembers the answer.',
      ],
      walkthrough: {
        title: 'Resolving api.example.com with an empty cache',
        steps: [
          'Your program asks the operating system for `api.example.com`. The OS has no cached answer and asks the configured resolver.',
          'The resolver asks a **root server**. The root does not know the address, but answers "ask the servers for `com`", with their addresses. This is a **referral**.',
          'The resolver asks a **`com` server**. It also does not know, and refers the resolver to the name servers for `example.com`.',
          'The resolver asks the **authoritative server** for `example.com`. This one holds the real records and answers: `api.example.com` is `203.0.113.10`, and you may keep that for 300 seconds.',
          'The resolver stores the answer with its 300-second **TTL** (time to live) and returns it. Your OS and often your program cache it too.',
          'For the next 300 seconds, every lookup of that name is answered from the cache. No server in the tree is asked.',
        ],
      },
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `dig +noall +answer api.example.com
# api.example.com.   300   IN   CNAME   lb.hosting.example.
# lb.hosting.example. 60   IN   A       203.0.113.10
#                     ^^^ seconds this answer may be cached`,
        },
      ],
    },
    {
      heading: 'Records and TTLs',
      paragraphs: [
        'The authoritative server holds **records** of several types, and you will meet four constantly. An **A** record maps a name to an IPv4 address, and **AAAA** does the same for IPv6. A **CNAME** says "this name is an alias for that other name", after which the resolver starts again with the new name. Hosting providers love CNAMEs: you point `api.example.com` at a name they control, and they can move your service between machines without you touching anything. A **TXT** record holds free text, and is mostly used to prove you own a domain.',
        'The TTL is the part with operational consequences. It is a promise you make to every cache in the world: "you may reuse this answer for this long". Caching is what makes DNS fast, and it is also why changes are slow. If a record has a TTL of one day and you change it, some users will keep reaching the old address for up to a day, and you cannot make them stop. Nothing is "propagating"; old answers are just expiring at different times.',
        'The practical technique follows directly. Before a planned move, lower the TTL to something like 60 seconds and wait for the **old** TTL to pass, so every cache has picked up the short value. Then make the change, which now takes effect within a minute everywhere. Afterwards raise the TTL again.',
      ],
      callout: {
        tone: 'warn',
        title: 'The JVM caches DNS too',
        body: 'A long-running Java process can hold on to an address after the DNS record changed, because it has its own cache on top of the operating system\'s. If a service keeps calling a dead address after a failover until you restart it, look at DNS caching (the `networkaddress.cache.ttl` security property) before you look at your code.',
      },
    },
    {
      heading: 'Hosting: where the process lives',
      paragraphs: [
        'A frontend build is a folder of files, and any static host can serve it. A backend is a **process** that must stay running, hold a port, reach a database, and be restarted when it dies. Hosting is the question of who takes care of that, and the options trade control for convenience.',
        'A **virtual machine** is a whole computer you rent: you install Java, copy your jar, and keep the OS patched. It offers the most control and the most chores. A **container platform** runs an image you built, a package holding your app together with everything it needs; you describe how many copies you want and the platform keeps them alive. This is the mainstream choice and the one the production track builds toward. A **platform as a service** takes your code or jar and handles the rest, including HTTPS and scaling; you give up some control and usually pay more per unit. **Serverless functions** run your code only while a request is in flight; they suit spiky, small workloads and fit poorly with JVM start-up time and long-lived connections.',
        'Whichever you choose, the same pieces appear in front of your process. A domain\'s DNS record points at a **load balancer**, not at your app. The load balancer terminates HTTPS and forwards each request to one of several identical copies of your service, skipping any copy that fails its health check. That is why the first lesson insisted that a copy must not keep user data in memory: the next request may land on a different copy.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a typical path',
          code: `browser
  │  DNS: api.example.com -> 203.0.113.10
  ▼
load balancer :443        (HTTPS ends here; health checks; picks a copy)
  ├─► app copy 1 :8080 ─┐
  ├─► app copy 2 :8080 ─┼─► database :5432
  └─► app copy 3 :8080 ─┘`,
        },
      ],
    },
    {
      heading: 'Reading network errors',
      paragraphs: [
        'Each layer in this lesson produces its own error, and the wording tells you where to look. **"Could not resolve host"** or `UnknownHostException` is DNS: the name is wrong, the record does not exist, or the resolver is unreachable. **"Connection refused"** means the address was reached and nothing is listening on that port: the process is down, on a different port, or bound to `127.0.0.1`. **"Connection timed out"** means packets are disappearing, almost always a firewall or security group. **"Port already in use"** is the opposite problem, on your own machine. Only once you get a status code have you reached HTTP.',
        'Work from the bottom up. `dig name` answers "does the name resolve, and to what?". `nc -vz host port` answers "can I open a connection?". `curl -v` answers "what does HTTP say?". Three commands, in that order, locate most "the API is down" reports in under a minute, and they stop you from debugging application code for a network problem.',
      ],
    },
  ],
  takeaways: [
    'A connection is to an address and a port; only one process can listen on a port.',
    '`127.0.0.1` accepts local connections only; `0.0.0.0` accepts them from any machine.',
    'DNS is a tree of referrals ending at an authoritative server, with every answer cached for its TTL.',
    'A DNS change takes up to the old TTL to reach everyone: lower the TTL before a planned move.',
    'A backend is a running process behind a load balancer, not a folder of files.',
  ],
  exercises: [
    {
      title: 'Plan a zero-surprise move',
      prompt:
        '`api.example.com` has an A record pointing at an old server, with a TTL of 86400 seconds (24 hours). You must move to a new server on Friday at 10:00 with as little split traffic as possible. Write the timeline: what you change, when, and what users experience at each point. Also say what must stay running after the switch, and for how long.',
      hints: [
        'If you change the address on Friday at 10:00 with the current TTL, when does the last user stop reaching the old server?',
        'A lower TTL only helps once caches have picked it up. How long does that take?',
        'After the switch, some caches still hold the old address for up to the (new, short) TTL.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'timeline.txt',
          code: `Wed 10:00  Lower the TTL from 86400 to 60. Address unchanged.
           Caches keep the old 24h answer until it expires.
Thu 10:00  24h later: every cache has re-fetched and now holds the 60s TTL.
Fri 10:00  Change the A record to the new server.
Fri 10:01  Within about 60 seconds all lookups return the new address.
Fri 10:15  Keep the OLD server running and serving until here (TTL plus margin),
           so nobody with a cached answer hits a dead machine.
Fri later  Raise the TTL again (for example 3600) to cut lookup traffic.`,
        },
      ],
      explanation:
        'You cannot shorten answers that are already cached; you can only wait for them to expire. So the TTL must be lowered at least one old-TTL ahead of the move. Both servers must work during the overlap, which also means they must share the same data.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A resolver walks a small fake DNS tree, follows referrals and aliases, and caches answers for exactly their TTL.',
    minutes: 35,
    steps: [
      'Run `./lab internet-dns-hosting`. Read `FakeInternet` in the test folder: it is a root server, a `com` server and two authoritative servers, each of which can only answer or refer.',
      'Implement `Resolver.resolve(name)`: start at the root, and keep asking the server you are referred to until you get an address.',
      'Handle an alias (CNAME) by resolving the target name from the root again. Return empty when a server says the name does not exist.',
      'Add the cache: store each answer with its expiry time taken from the injected `Clock`, and do not ask any server while the entry is fresh. The tests count queries to prove it.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Spring Boot fails to start with "Port 8080 was already in use". What is the cause?',
      [
        'The firewall is blocking port 8080',
        'Another process is listening on it',
        'The DNS record has not expired yet',
        'The port number is above the limit',
      ],
      1,
      'Only one process can listen on a port. An earlier run of your app, or another program, still holds 8080. Find it with `lsof -i :8080` and stop it.',
    ),
    q(
      'Predict the output',
      'The record below was changed to a new address at 12:00. A resolver cached the old answer at 11:50. Until when can it keep returning the old address?',
      ['12:00', '12:10', '12:50', '13:00'],
      2,
      'The cache keeps the answer for the TTL it was given: 3600 seconds from 11:50 is 12:50. The time of the change does not shorten answers that are already cached.',
      `api.example.com.   3600   IN   A   203.0.113.10`,
    ),
    q(
      'Spot the bug',
      'This service works with `curl localhost:8080` on the server itself, but other machines get "connection refused". Which setting is responsible?',
      [
        'The context path is set to slash',
        'The app name contains a hyphen',
        'The port is under ten thousand',
        'The listen address is loopback',
      ],
      3,
      '`127.0.0.1` accepts connections only from the same machine. To be reachable from elsewhere (including from outside a container) the server must listen on `0.0.0.0`.',
      `server.address=127.0.0.1
server.port=8080
server.servlet.context-path=/
spring.application.name=task-api`,
    ),
    q(
      undefined,
      'A resolver with an empty cache looks up `api.example.com`. Which server gives it the actual address?',
      [
        'A root server, which knows all names',
        'The server for the `com` domain',
        'The authoritative server for the domain',
        'The server that last cached the name',
      ],
      2,
      'The root and `com` servers only refer the resolver onward. The authoritative server for `example.com` holds the records and answers with the address and its TTL.',
    ),
    q(
      'Which is better',
      'You will move a service to a new address next week and want the switch to take effect within a minute. What should you do first?',
      [
        'Lower the TTL well before the move',
        'Raise the TTL to keep caches warm',
        'Change the address, then lower the TTL',
        'Restart the root servers on the day',
      ],
      0,
      'Caches must first pick up the short TTL, which takes up to the old TTL. Lowering it at the same time as the change is too late: old answers are already cached for the long period.',
    ),
  ],
  recall: [
    {
      prompt: 'Walk through a DNS lookup of `api.example.com` from an empty cache. Who is asked, and what does each say?',
      answer:
        'The OS asks a resolver. The resolver asks a root server, which refers it to the `com` servers; a `com` server refers it to the name servers for `example.com`; that authoritative server returns the address with a TTL. The resolver caches the answer for the TTL and returns it.',
    },
    {
      prompt: 'What is the difference between a server listening on `127.0.0.1` and on `0.0.0.0`, and what symptom does the wrong choice cause?',
      answer:
        '`127.0.0.1` accepts connections from the same machine only; `0.0.0.0` accepts them on every network interface. A service bound to `127.0.0.1` works locally but gives "connection refused" from other machines or from outside its container.',
    },
    {
      prompt: 'Match each error to its layer: "could not resolve host", "connection refused", "connection timed out", a 404.',
      answer:
        'Could not resolve host: DNS. Connection refused: the machine was reached but nothing listens on that port. Timed out: packets dropped, usually a firewall. 404: HTTP worked and the server has no such path.',
    },
  ],
};
