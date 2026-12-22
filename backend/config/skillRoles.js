const skillRoles = {
  'Frontend Developer': [
    {
      name: 'HTML',
      whyItMatters: 'HTML gives web pages their structure and makes content understandable to browsers and assistive technology.',
      beginnerTask: 'Create a one-page profile with one h1, two section headings, a semantic navigation list, and links to both sections. Open each link and confirm it lands on the matching section.',
    },
    {
      name: 'CSS',
      whyItMatters: 'CSS is used to create readable, responsive layouts and polished user interfaces.',
      beginnerTask: 'Add a centered content area, readable spacing, and a two-column card layout to your profile page. Add a media query at 600px that stacks the cards, then check the page at 390px and 1280px without horizontal scrolling.',
    },
    {
      name: 'JavaScript',
      whyItMatters: 'JavaScript adds behavior and interactivity to web applications.',
      beginnerTask: 'Build a small form with name and email inputs. In a submit event listener, trim both values and check that neither is empty. Show an inline error beside the form for missing values and a success message when both are filled; verify the empty, one-field, and both-fields cases.',
    },
    {
      name: 'React',
      whyItMatters: 'React is widely used to build interactive interfaces from reusable components.',
      beginnerTask: 'Build a task-list component that receives three task labels as props and tracks completed tasks in state. Add a button to toggle each task and show a completed count that changes from 0 to 3 as you mark tasks done.',
    },
    {
      name: 'Git',
      whyItMatters: 'Git helps developers track changes and collaborate safely on shared code.',
      beginnerTask: 'Create a repository for your profile page, commit the initial version, then create a feature branch and change one heading. Inspect the diff, commit the change, and merge the branch so the main branch contains both commits.',
    },
    {
      name: 'Responsive Design',
      whyItMatters: 'Responsive design helps interfaces work across different screen sizes and devices.',
      beginnerTask: 'Make the page navigation horizontal above 600px and wrap or stack it below 600px with a CSS media query. Check at 390px and 1280px and confirm every link remains visible without horizontal scrolling.',
    },
    {
      name: 'Accessibility',
      whyItMatters: 'Accessible interfaces can be used by people with different abilities and input methods.',
      beginnerTask: 'Give each form control a visible label and add a clear :focus-visible outline to links and buttons. Reload the page, use Tab and Shift+Tab to reach all three controls in order, and activate one link with Enter without using a mouse.',
    },
  ],
  'Backend Developer': [
    {
      name: 'JavaScript',
      whyItMatters: 'JavaScript is the language used to implement application logic in a Node.js backend.',
      beginnerTask: 'Build a small form with name and email inputs. In a submit event listener, trim both values and check that neither is empty. Show an inline error for missing values and a success message when both are filled; verify the empty, one-field, and both-fields cases.',
    },
    {
      name: 'Node.js',
      whyItMatters: 'Node.js provides the runtime for building and operating JavaScript server applications.',
      beginnerTask: 'Create a JSON file containing five expenses and write a Node.js script that reads it with the built-in file system module. Print the number of expenses and their total; run it and check both values against the file.',
    },
    {
      name: 'Express.js',
      whyItMatters: 'Express.js is a common framework for defining HTTP routes and middleware in Node.js.',
      beginnerTask: 'Create a POST /messages Express route that accepts { "text": "..." }. Return status 400 with an error when text is missing or blank; trim valid text and return it with status 201. Try one valid request and two invalid requests.',
    },
    {
      name: 'REST APIs',
      whyItMatters: 'REST API conventions help clients and servers communicate through predictable HTTP endpoints.',
      beginnerTask: 'Create GET /books and POST /books endpoints backed by an in-memory list of three books. Confirm GET returns all three; POST one valid book and confirm status 201 and that a later GET returns four.',
    },
    {
      name: 'Databases',
      whyItMatters: 'Backend services use databases to persist and retrieve application data reliably.',
      beginnerTask: 'Create a notes table with title and category columns in a local development database. Insert three notes across two categories, query one category, and confirm the result contains exactly its two notes.',
    },
    {
      name: 'Git',
      whyItMatters: 'Git tracks backend changes and supports collaboration and code review.',
      beginnerTask: 'Create a feature branch for a small API change, edit one route, and inspect the diff to confirm only that route changed. Commit the change and merge the branch into main.',
    },
    {
      name: 'Testing',
      whyItMatters: 'Automated tests catch regressions and verify that APIs handle valid and invalid input.',
      beginnerTask: 'Write two automated tests for a route: one valid request that checks status 201 and the returned record, and one missing-field request that checks status 400. Run the test file and confirm both tests pass.',
    },
  ],
  'Data Analyst': [
    {
      name: 'Spreadsheets',
      whyItMatters: 'Spreadsheets are commonly used to inspect, organize, and summarize tabular data.',
      beginnerTask: 'Enter ten sample sales rows with date, category, and amount columns. Use SUM to calculate total sales and SUMIF to total one category, then filter to that category and verify the filtered amounts match the SUMIF result.',
    },
    {
      name: 'SQL',
      whyItMatters: 'SQL is used to retrieve and aggregate structured data from relational databases.',
      beginnerTask: 'Create customers and orders tables with three customers and five orders. Write a JOIN with GROUP BY to show each customer and their order total, then use WHERE to return only totals above 50; verify the output has the expected customer names.',
    },
    {
      name: 'Statistics',
      whyItMatters: 'Basic statistics help analysts summarize data and interpret patterns carefully.',
      beginnerTask: 'Use these ten values: 2, 3, 3, 4, 5, 6, 7, 8, 9, 13. Calculate the mean, median, and range, then write one sentence explaining how the high value affects the mean compared with the median.',
    },
    {
      name: 'Data Visualization',
      whyItMatters: 'Clear visualizations make trends and comparisons easier to understand.',
      beginnerTask: 'Enter six months of sample sales data and create a bar chart to compare months plus a line chart to show the trend. Add a title and axis labels to each, then write one data-backed observation for each chart.',
    },
    {
      name: 'Data Cleaning',
      whyItMatters: 'Cleaning helps address missing, inconsistent, or duplicated values before analysis.',
      beginnerTask: 'Make a 12-row sample sheet with one duplicate, two blank cells, and two inconsistent date formats. Mark each issue, remove the duplicate, fill or flag the blanks, standardize dates, and report the issue count before and after cleaning.',
    },
    {
      name: 'Dashboards',
      whyItMatters: 'Dashboards present useful indicators together so people can monitor results efficiently.',
      beginnerTask: 'Build a one-page dashboard from a small sales table with three labeled metrics (total sales, order count, and average order value) and one monthly chart. Recalculate each metric from the source rows and confirm the displayed values match.',
    },
    {
      name: 'Communication',
      whyItMatters: 'Analysts need to explain findings and limitations clearly to non-technical audiences.',
      beginnerTask: 'Write a three-sentence summary of one chart: state a finding with two values from the chart, explain what comparison supports it, and give one limitation. Avoid claiming that one value caused another.',
    },
  ],
}

module.exports = skillRoles
