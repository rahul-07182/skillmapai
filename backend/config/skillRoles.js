const skillRoles = {
  'Frontend Developer': [
    {
      name: 'HTML',
      whyItMatters: 'HTML gives web pages their structure and makes content understandable to browsers and assistive technology.',
      beginnerTask: 'Build a simple profile page using headings, paragraphs, links, and a semantic form.',
    },
    {
      name: 'CSS',
      whyItMatters: 'CSS is used to create readable, responsive layouts and polished user interfaces.',
      beginnerTask: 'Style your profile page and make it usable on both a phone and a desktop.',
    },
    {
      name: 'JavaScript',
      whyItMatters: 'JavaScript adds behavior and interactivity to web applications.',
      beginnerTask: 'Add a button that validates a small form and displays a helpful result.',
    },
    {
      name: 'React',
      whyItMatters: 'React is widely used to build interactive interfaces from reusable components.',
      beginnerTask: 'Create a small task list using components, props, and state.',
    },
    {
      name: 'Git',
      whyItMatters: 'Git helps developers track changes and collaborate safely on shared code.',
      beginnerTask: 'Create a repository, commit your profile page, and practice creating a feature branch.',
    },
    {
      name: 'Responsive Design',
      whyItMatters: 'Responsive design helps interfaces work across different screen sizes and devices.',
      beginnerTask: 'Use a CSS media query to adapt your page navigation for a narrow screen.',
    },
    {
      name: 'Accessibility',
      whyItMatters: 'Accessible interfaces can be used by people with different abilities and input methods.',
      beginnerTask: 'Navigate your page with only a keyboard and add visible focus styles to interactive elements.',
    },
  ],
  'Backend Developer': [
    {
      name: 'JavaScript',
      whyItMatters: 'JavaScript is the language used to implement application logic in a Node.js backend.',
      beginnerTask: 'Write a small JavaScript module that validates and transforms a list of records.',
    },
    {
      name: 'Node.js',
      whyItMatters: 'Node.js provides the runtime for building and operating JavaScript server applications.',
      beginnerTask: 'Write a Node.js script that reads a JSON file and summarizes its contents.',
    },
    {
      name: 'Express.js',
      whyItMatters: 'Express.js is a common framework for defining HTTP routes and middleware in Node.js.',
      beginnerTask: 'Create an Express route that accepts a JSON object and returns a validated response.',
    },
    {
      name: 'REST APIs',
      whyItMatters: 'REST API conventions help clients and servers communicate through predictable HTTP endpoints.',
      beginnerTask: 'Design and implement GET and POST endpoints for a simple collection.',
    },
    {
      name: 'Databases',
      whyItMatters: 'Backend services use databases to persist and retrieve application data reliably.',
      beginnerTask: 'Save and retrieve a small collection of records using a local development database.',
    },
    {
      name: 'Git',
      whyItMatters: 'Git tracks backend changes and supports collaboration and code review.',
      beginnerTask: 'Commit a small API feature on a branch and review its diff before merging.',
    },
    {
      name: 'Testing',
      whyItMatters: 'Automated tests catch regressions and verify that APIs handle valid and invalid input.',
      beginnerTask: 'Write tests for a route’s successful response and one invalid request.',
    },
  ],
  'Data Analyst': [
    {
      name: 'Spreadsheets',
      whyItMatters: 'Spreadsheets are commonly used to inspect, organize, and summarize tabular data.',
      beginnerTask: 'Use spreadsheet formulas and filters to summarize a small public dataset.',
    },
    {
      name: 'SQL',
      whyItMatters: 'SQL is used to retrieve and aggregate structured data from relational databases.',
      beginnerTask: 'Practice SELECT, WHERE, GROUP BY, and JOIN queries on sample tables.',
    },
    {
      name: 'Statistics',
      whyItMatters: 'Basic statistics help analysts summarize data and interpret patterns carefully.',
      beginnerTask: 'Calculate mean, median, and spread for a small dataset and explain the differences.',
    },
    {
      name: 'Data Visualization',
      whyItMatters: 'Clear visualizations make trends and comparisons easier to understand.',
      beginnerTask: 'Create a bar chart and a line chart from a public dataset, then write one observation for each.',
    },
    {
      name: 'Data Cleaning',
      whyItMatters: 'Cleaning helps address missing, inconsistent, or duplicated values before analysis.',
      beginnerTask: 'Find and document missing values and duplicates in a sample spreadsheet, then clean them.',
    },
    {
      name: 'Dashboards',
      whyItMatters: 'Dashboards present useful indicators together so people can monitor results efficiently.',
      beginnerTask: 'Build a one-page dashboard with three clearly labeled metrics and a chart.',
    },
    {
      name: 'Communication',
      whyItMatters: 'Analysts need to explain findings and limitations clearly to non-technical audiences.',
      beginnerTask: 'Write a short summary of a chart that states one finding and one caveat.',
    },
  ],
}

module.exports = skillRoles
