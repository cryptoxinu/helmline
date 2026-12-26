# The iPhone app through TestFlight

GitHub builds the app in your fork. Your Mac signs it and sends it to Apple. Your keys never leave the Mac, and none is on GitHub.

You need a paid Apple Developer membership, and on the Mac: Xcode, the Node version that `package.json` names, and [GitHub's command-line tool](https://cli.github.com), signed in.

## First: your own identifiers

Apple gives an app identifier to one team only, so the ones in this repository work for nobody else.

1. Fork this repository on GitHub, with all branches and tags, and clone your fork. On the fork's Actions page, switch the workflows on.
2. In `fork/identity.json`, change `bundleId` to one of your own, such as `com.yourname.helmline`, and `repo` to `<you>/<your fork>`.
3. Have every file written again with them:

   ```
   git commit -am "chore: my identifiers"
   git clone https://github.com/pingdotgg/t3code.git ../t3code     # upstream's code; it is only read
   ./fk setup
   ./fk rebase --upstream ../t3code
   ```

   The last line it prints names a branch, `candidate/rules-` and eight characters. Put it in here:

   ```
   git merge --ff-only <that branch>
   ./fk verify && git push origin 'refs/tags/base/*' main
   ```

4. The push starts the workflow "iPhone app". It takes up to an hour. If it does not start, start it by hand on `main`.

Below, `<id>` is your `bundleId`.

## Once, with Apple

1. **Your team id.** [developer.apple.com/account](https://developer.apple.com/account), Membership details: ten letters and digits.
2. **A key for sending the app.** [App Store Connect](https://appstoreconnect.apple.com/access/integrations/api), Users and Access, Integrations, App Store Connect API, Team Keys. Make one with the role **Admin**; a lesser role cannot use the certificate that Apple keeps for you. Download it, which works only once, and copy the **Issuer ID** above the list.
3. **Register the identifiers.** Run the command under "Each time"; it needs no finished build yet. It registers `<id>`, `<id>.sharing` and `<id>.widgets` and ends with "App Store Connect has no app". That is expected.
4. **The app itself.** App Store Connect, Apps, +, New App: iOS, any name that is free, your language, the identifier from step 3, any SKU. Under User Access, choose **Limited Access** and only the people who may see it; admins of the account always can. Nothing else has to be filled in.
5. **The app group,** through which the app fills its widget and the Lock Screen card. [developer.apple.com/account](https://developer.apple.com/account/resources/identifiers/list/applicationGroup), Identifiers, App Groups, +: `group.<id>`. Then open each of the three identifiers of step 3, App Groups, Edit, and choose the group. Apple has no way to do this with a key.
6. **Send the first build.** When "iPhone app" is green on GitHub, run the same command again.
7. **Yourself as a tester.** On the app's TestFlight page: Internal Testing, +, make a group with automatic distribution and add yourself. The builds are marked for internal testing only, so Apple does not let them go to outside testers, and testers of your other apps do not get them. Then install Apple's TestFlight app on the iPhone and sign in with the same Apple Account.
8. **A key for messages and the Lock Screen card.** This is another key than the one in step 2; [Messages when a thread needs you](RUNNING.md#messages-when-a-thread-needs-you) has the three steps.

## Each time

```
./fk testflight --key ~/path/AuthKey_XXXXXXXXXX.p8 --issuer <issuer id> --team <team id>
```

It takes the newest archive that your fork built on GitHub from a commit that is on `main`, also when the build began on a branch, gives it your team and the next build number, checks it, has Xcode sign and send it, and waits until TestFlight has it. That is often a quarter of an hour, most of it Apple's. A build works for 90 days.

`./fk testflight --rehearse` does all of it that needs no key and sends nothing. To build on your Mac instead of GitHub, you need Xcode 27 and CocoaPods: `./fk install`, then `./fk ios --out <folder>`, and add `--archive <folder>/Helmline.xcarchive` to the command.

## When it stops

| It says                         | Do this                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| Apple does not accept this key  | The key, its file name or the issuer id do not belong together, or the key was revoked |
| App Store Connect has no app    | "Once, with Apple", step 4                                                             |
| The archive is not right        | It was built with other identifiers, or the build is broken; the lines below say which |
| Something about cloud signing   | The key from step 2 does not have the role Admin                                       |
| A required agreement is missing | Accept the new agreement on developer.apple.com                                        |
| No profiles were found          | The app group of step 5 is missing, or one of the three identifiers is not in it       |
| The app group is not available  | Another team has registered this identifier; choose one of your own, as at the top     |
