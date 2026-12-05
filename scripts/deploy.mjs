import ghPages from 'gh-pages';

ghPages.publish('dist/dqm-forge/browser', {
  dotfiles: true,
  message: 'Deploy DQM Forge\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>',
}, error => {
  if (error) {
    console.error('GitHub Pages deployment failed:', error.message);
    process.exitCode = 1;
    return;
  }
  console.log('Published to gh-pages. GitHub Pages will update at https://bzega.github.io/dqm-forge/');
});
